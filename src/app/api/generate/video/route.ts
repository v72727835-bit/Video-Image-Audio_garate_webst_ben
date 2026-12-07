import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { generateVideo } from "@/lib/leonardo";
import { getKey } from "@/lib/keys";
import { routeModels, estimateCredits, runRouted, attemptsOf, billableCredits } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";
import fs from "fs";
import crypto from "crypto";
import { audioFile, generationMediaFile } from "@/lib/storage";
import { synthesizeSpeech } from "@/lib/voice";
import { muxNarration } from "@/lib/media";

export const maxDuration = 300;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to generate." }, { status: 401 });
  }

  let jobId: string | null = null;
  try {
    const { prompt, aspectRatio, duration, idempotencyKey, quality: rawQuality, withVoice, voiceText, voiceName, voiceStyle } = await req.json();
    const quality = rawQuality === "standard" ? "standard" : "high";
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

    const dur = Math.min(Math.max(Number(duration) || 5, 4), 30);
    const elevenKey = withVoice ? await getKey("ELEVENLABS_API_KEY") : "";
    if (withVoice && !elevenKey) {
      return NextResponse.json({ error: "Video narration needs an ElevenLabs API key. Add it in Admin → API Keys, or turn off narration." }, { status: 503 });
    }
    const models = await routeModels({ task: "video", plan: user.plan });
    const estimate = estimateCredits(models, dur);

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
      return NextResponse.json(
        { error: "This request is already being processed.", code: "duplicate" },
        { status: 409 }
      );
    }

    const apiKey = await getKey("LEONARDO_API_KEY");
    const routed = await runRouted({
      models,
      maxAttempts: job.maxAttempts,
      timeoutMs: 280_000,
      beat: () => heartbeat(jobId!),
      run: (m) =>
        generateVideo({
          prompt,
          duration: dur,
          aspectRatio,
          apiKey: m.provider === "mock" ? "" : apiKey,
        }),
    });
    const result = routed.result;

    let outputs = result.outputs;
    if (withVoice) {
      const text = String(voiceText || prompt).trim().slice(0, 2500);
      const voiceId = (await getKey("ELEVENLABS_VOICE_ID")) || "21m00Tcm4TlvDq8ikWAM";
      if (!elevenKey) throw new Error("Video narration provider is unavailable.");
      if (!outputs[0]) throw new Error("The video provider returned no video to add narration to.");
      const videoPath = audioFile(session.id, `${crypto.randomUUID()}.mp4`);
      const audioName = `${crypto.randomUUID()}.mp3`;
      const audioPath = audioFile(session.id, audioName);
      const mediaName = `${crypto.randomUUID()}.mp4`;
      const finalPath = generationMediaFile(session.id, mediaName);
      try {
        const response = await fetch(outputs[0]);
        if (!response.ok) throw new Error("Could not download the generated video for narration.");
        fs.writeFileSync(videoPath, Buffer.from(await response.arrayBuffer()));
        await synthesizeSpeech(text, audioPath, elevenKey, voiceId, { style: [voiceName, voiceStyle].filter(Boolean).join(", "), quality });
        await muxNarration(videoPath, audioPath, finalPath, quality);
        outputs = [`/api/media/${mediaName}`];
      } catch (error) {
        fs.rmSync(finalPath, { force: true });
        throw error;
      } finally {
        fs.rmSync(audioPath, { force: true });
        fs.rmSync(videoPath, { force: true });
        fs.rmSync(audioFile(session.id, audioName), { force: true });
      }
    }

    const fin = await finishJob(jobId, {
      actualCredits: billableCredits(routed.model, dur, routed.result.mock),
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
      model: routed.model.name,
      aspectRatio: aspectRatio || "16:9",
      duration: dur,
      status: "completed",
      outputs,
      thumbnail: result.thumbnail,
      creditsUsed: fin.actualCredits,
      providerJobId: result.providerJobId,
      mock: result.mock,
    });
    await GenerationJob.updateOne({ _id: jobId }, { $set: { meta: { generationId: String(gen._id) } } });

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
