import { NextResponse } from "next/server";
import fs from "fs";
import crypto from "crypto";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { getKey } from "@/lib/keys";
import { getOwnedAsset } from "@/lib/assets";
import { assetFile, audioFile, generationMediaFile } from "@/lib/storage";
import { synthesizeSpeech, narrationSeconds } from "@/lib/voice";
import { resolveOwnedVoiceId } from "@/lib/voiceClone";
import { composeTalkingVideo } from "@/lib/avatar";
import { gradientDataUri } from "@/lib/leonardo";
import { routeModels, estimateCredits, runRouted, attemptsOf, billableCredits } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";
import { logActivity } from "@/lib/activity";

export const maxDuration = 300;
const SAMPLE = "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";
const MAX_SCRIPT = 1500;

/** AI Actor Studio: an avatar image + a script -> a lip-synced talking video
 *  (ElevenLabs TTS -> Flows avatar). Credit-ledgered like any generation. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  let jobId: string | null = null;
  let audioPath = "";
  let mediaPath = "";
  try {
    const body = await req.json();
    const script = String(body.script || "").trim().slice(0, MAX_SCRIPT);
    if (script.length < 3) return NextResponse.json({ error: "Write the script your avatar should say." }, { status: 400 });
    const resolution = ["480p", "720p", "1080p"].includes(body.resolution) ? body.resolution : "720p";
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined;

    await connectDB();
    await recoverStaleJobs();
    const user = await User.findById(session.id);
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const avatar = await getOwnedAsset(session.id, String(body.avatarAssetId || ""));

    const seconds = narrationSeconds(script);
    const models = await routeModels({ task: "avatar", plan: user.plan });
    const estimate = estimateCredits(models, seconds);

    const { job, duplicate } = await startJob({
      userId: session.id,
      task: "avatar",
      estimate,
      provider: models[0].provider,
      modelKey: models[0].key,
      idempotencyKey,
    });
    jobId = String(job._id);
    if (duplicate) {
      const gid = (job.meta as { generationId?: string } | undefined)?.generationId;
      if (job.status === "succeeded" && gid) {
        const gen = await Generation.findById(gid);
        const fresh = await User.findById(session.id).select("credits");
        if (gen) return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
      }
      return NextResponse.json({ error: "This request is already being processed.", code: "duplicate" }, { status: 409 });
    }

    const elevenKey = await getKey("ELEVENLABS_API_KEY");

    const routed = await runRouted({
      models,
      maxAttempts: job.maxAttempts,
      timeoutMs: 290_000,
      beat: () => heartbeat(jobId!),
      run: async (m) => {
        if (m.provider === "mock" || !elevenKey) {
          // Demo avatar: no real provider configured.
          return { outputs: [SAMPLE], thumbnail: gradientDataUri("avatar" + avatar._id, 720, 1280), providerJobId: "mock-avatar", mock: true };
        }
        // 1) narration audio
        const voiceId = (await resolveOwnedVoiceId(session.id, body.cloneId)) || (await getKey("ELEVENLABS_VOICE_ID")) || "21m00Tcm4TlvDq8ikWAM";
        audioPath = audioFile(session.id, `${crypto.randomUUID()}.mp3`);
        await synthesizeSpeech(script, audioPath, elevenKey, voiceId, { quality: "high" });
        const audioBytes = fs.readFileSync(audioPath);
        // 2) talking avatar video
        const imgBytes = fs.readFileSync(assetFile(session.id, avatar.file));
        const vid = await composeTalkingVideo(elevenKey, {
          image: { bytes: imgBytes, mime: avatar.mime || "image/png" },
          audio: { bytes: audioBytes, mime: "audio/mpeg" },
          resolution: resolution as "480p" | "720p" | "1080p",
        });
        return { outputs: [vid.contentUrl], thumbnail: "", providerJobId: "flows-avatar", mock: false };
      },
    });

    let outputs = routed.result.outputs;
    if (!routed.result.mock && /^https?:/.test(outputs[0])) {
      const name = `${crypto.randomUUID()}.mp4`;
      mediaPath = generationMediaFile(session.id, name);
      const resp = await fetch(outputs[0]);
      if (!resp.ok) throw new Error("Could not download the avatar video.");
      fs.writeFileSync(mediaPath, Buffer.from(await resp.arrayBuffer()));
      outputs = [`/api/media/${name}`];
    }

    const fin = await finishJob(jobId, {
      actualCredits: billableCredits(routed.model, seconds, routed.result.mock),
      providerJobId: routed.result.providerJobId,
      attempts: routed.attempts,
      latencyMs: routed.latencyMs,
      modelKey: routed.model.key,
      provider: routed.model.provider,
      fallbackFrom: routed.fallbackFrom,
    });

    const gen = await Generation.create({
      user: user._id,
      kind: "video",
      prompt: `Talking avatar · ${script.slice(0, 80)}`,
      model: routed.model.name,
      aspectRatio: "9:16",
      duration: seconds,
      status: "completed",
      outputs,
      thumbnail: routed.result.thumbnail,
      creditsUsed: fin.actualCredits,
      providerJobId: routed.result.providerJobId,
      mock: routed.result.mock,
    });
    await GenerationJob.updateOne({ _id: jobId }, { $set: { meta: { generationId: String(gen._id), source: "actor" } } });
    await logActivity(user.email, "actor.generate", String(gen._id), { changes: [`talking avatar · ${seconds}s`] });

    const fresh = await User.findById(session.id).select("credits");
    return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
  } catch (err) {
    if (mediaPath) fs.rmSync(mediaPath, { force: true });
    if (jobId) {
      const j = await GenerationJob.findById(jobId).select("status");
      if (j && j.status === "running") {
        await failJob(jobId, err instanceof Error ? err.message : "Generation failed", attemptsOf(err));
      }
    }
    return errorResponse(err);
  } finally {
    if (audioPath) fs.rmSync(audioPath, { force: true });
  }
}
