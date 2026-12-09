import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { generateVideo, normalizeVideoQuality, VIDEO_MIN_SEC, VIDEO_MAX_SEC } from "@/lib/leonardo";
import { getKey } from "@/lib/keys";
import { routeModels, estimateCredits, runRouted, attemptsOf, billableCredits, qualityFactor } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";
import { runInBackground } from "@/lib/background";
import fs from "fs";
import crypto from "crypto";
import { audioFile, generationMediaFile } from "@/lib/storage";
import { synthesizeSpeech } from "@/lib/voice";
import { muxNarration } from "@/lib/media";
import { getOwnedAsset, leonardoRefId } from "@/lib/assets";

export const maxDuration = 300;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to generate." }, { status: 401 });
  }

  let jobId: string | null = null;
  try {
    const body = await req.json();
    const { prompt, aspectRatio, duration, idempotencyKey, withVoice, voiceText, voiceName, voiceStyle } = body;
    const quality = normalizeVideoQuality(body.quality);
    const nativeAudio = body.nativeAudio === true;
    const negativePrompt = typeof body.negativePrompt === "string" ? body.negativePrompt.trim().slice(0, 1000) : "";
    const background = body.async === true;
    if (!prompt || String(prompt).trim().length < 3) {
      return NextResponse.json(
        { error: "Write a slightly longer prompt to generate." },
        { status: 400 }
      );
    }

    await connectDB();
    await recoverStaleJobs();
    const user = await User.findById(session.id);
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const dur = Math.round(Math.min(Math.max(Number(duration) || 5, VIDEO_MIN_SEC), VIDEO_MAX_SEC));
    const elevenKey = withVoice ? await getKey("ELEVENLABS_API_KEY") : "";
    if (withVoice && !elevenKey) {
      return NextResponse.json({ error: "Video narration needs an ElevenLabs API key. Add it in Admin → API Keys, or turn off narration." }, { status: 503 });
    }
    // Image to video: an owned uploaded image becomes the opening frame.
    const startAsset = typeof body.startAssetId === "string" && body.startAssetId
      ? await getOwnedAsset(session.id, body.startAssetId)
      : null;
    const models = await routeModels({ task: "video", plan: user.plan });
    const units = dur * qualityFactor("video", quality, { nativeAudio });
    const estimate = estimateCredits(models, units);

    const { job, duplicate } = await startJob({
      userId: session.id,
      task: "video",
      estimate,
      provider: models[0].provider,
      modelKey: models[0].key,
      idempotencyKey: typeof idempotencyKey === "string" ? idempotencyKey : undefined,
    });
    jobId = String(job._id);

    if (duplicate) {
      const gid = (job.meta as { generationId?: string } | undefined)?.generationId;
      if (job.status === "succeeded" && gid) {
        const gen = await Generation.findById(gid);
        const fresh = await User.findById(session.id).select("credits");
        if (gen) return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
      }
      if (background && job.status === "running") return NextResponse.json({ jobId, status: "running" }, { status: 202 });
      return NextResponse.json(
        { error: "This request is already being processed.", code: "duplicate" },
        { status: 409 }
      );
    }

    const id = jobId;
    const work = async () => {
      const apiKey = await getKey("LEONARDO_API_KEY");
      const startFrameId = startAsset && apiKey ? await leonardoRefId(startAsset, apiKey) : undefined;
      const routed = await runRouted({
        models,
        maxAttempts: job.maxAttempts,
        timeoutMs: 560_000,
        beat: () => heartbeat(id),
        run: (m) =>
          generateVideo({
            prompt,
            duration: dur,
            aspectRatio,
            quality,
            withAudio: nativeAudio && !withVoice,
            negativePrompt,
            startFrameId: m.provider === "mock" ? undefined : startFrameId,
            apiKey: m.provider === "mock" ? "" : apiKey,
          }),
      });
      const result = routed.result;
      await heartbeat(id);

      let outputs = result.outputs;
      if (withVoice) {
        const text = String(voiceText || prompt).trim().slice(0, 2500);
        const voiceId = (await getKey("ELEVENLABS_VOICE_ID")) || "21m00Tcm4TlvDq8ikWAM";
        if (!outputs[0]) throw new Error("The video provider returned no video to add narration to.");
        const videoPath = audioFile(session.id, `${crypto.randomUUID()}.mp4`);
        const audioPath = audioFile(session.id, `${crypto.randomUUID()}.mp3`);
        const mediaName = `${crypto.randomUUID()}.mp4`;
        const finalPath = generationMediaFile(session.id, mediaName);
        try {
          const response = await fetch(outputs[0]);
          if (!response.ok) throw new Error("Could not download the generated video for narration.");
          fs.writeFileSync(videoPath, Buffer.from(await response.arrayBuffer()));
          await synthesizeSpeech(text, audioPath, elevenKey, voiceId, {
            style: [voiceName, voiceStyle].filter(Boolean).join(", "),
            quality: quality === "480p" ? "standard" : "high",
          });
          await muxNarration(videoPath, audioPath, finalPath, quality === "480p" ? "standard" : "high");
          outputs = [`/api/media/${mediaName}`];
        } catch (error) {
          fs.rmSync(finalPath, { force: true });
          throw error;
        } finally {
          fs.rmSync(audioPath, { force: true });
          fs.rmSync(videoPath, { force: true });
        }
      }

      // Bill what was actually delivered: a model that ignores the duration
      // (Motion 2.0 fallback, ~5s) is billed for 5s, not the requested length.
      const billedSec = result.durationHonoured === false ? Math.min(dur, 5) : dur;
      const fin = await finishJob(id, {
        actualCredits: billableCredits(routed.model, billedSec * qualityFactor("video", quality, { nativeAudio }), result.mock),
        providerJobId: result.providerJobId,
        attempts: routed.attempts,
        latencyMs: routed.latencyMs,
        modelKey: routed.model.key,
        provider: routed.model.provider,
        fallbackFrom: routed.fallbackFrom,
      });

      const gen = await Generation.create({
        user: user._id,
        kind: "video",
        prompt,
        model: result.modelUsed && !result.mock ? `${routed.model.name} · ${result.modelUsed} · ${quality}` : routed.model.name,
        aspectRatio: aspectRatio || "16:9",
        duration: billedSec,
        status: "completed",
        outputs,
        thumbnail: result.thumbnail,
        creditsUsed: fin.actualCredits,
        providerJobId: result.providerJobId,
        mock: result.mock,
      });
      await GenerationJob.updateOne({ _id: id }, { $set: { meta: { generationId: String(gen._id) } } });
      return gen;
    };

    if (background) {
      runInBackground(id, work);
      return NextResponse.json({ jobId: id, status: "running" }, { status: 202 });
    }

    const gen = await work();
    const fresh = await User.findById(session.id).select("credits");
    return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
  } catch (err) {
    if (jobId) {
      const j = await GenerationJob.findById(jobId).select("status");
      if (j && j.status === "running") {
        await failJob(jobId, err instanceof Error ? err.message : "Generation failed", attemptsOf(err));
      }
    }
    return errorResponse(err);
  }
}
