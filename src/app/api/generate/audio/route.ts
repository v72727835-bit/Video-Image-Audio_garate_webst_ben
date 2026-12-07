import fs from "fs";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { getKey } from "@/lib/keys";
import { routeModels, estimateCredits, runRouted, attemptsOf, billableCredits } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs, JobError } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";
import { audioFile } from "@/lib/storage";
import { generateMusic } from "@/lib/music";
import { synthesizeSpeech, narrationSeconds } from "@/lib/voice";
import { resolveOwnedVoiceId } from "@/lib/voiceClone";

export const maxDuration = 120;

const MOODS = ["cinematic", "calm", "upbeat", "dramatic"];
const MAX_CHARS = 2500;
const MAX_PROMPT = 500;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in to generate." }, { status: 401 });

  let jobId: string | null = null;
  let file = "";
  try {
    const body = await req.json();
    const kind: "voice" | "music" = body.kind === "music" ? "music" : "voice";
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined;

    let text = "";
    let seconds = 0;
    let mood = "cinematic";
    let singer = "";
    let genre = "";
    let tone = "";
    const quality = body.quality === "standard" ? "standard" : "high";
    if (kind === "voice") {
      text = String(body.text || "").trim();
      if (text.length < 3) return NextResponse.json({ error: "Write the text you want narrated." }, { status: 400 });
      if (text.length > MAX_CHARS) {
        return NextResponse.json({ error: `Keep it under ${MAX_CHARS} characters per voice-over.` }, { status: 400 });
      }
      seconds = narrationSeconds(text);
    } else {
      mood = MOODS.includes(body.mood) ? body.mood : "cinematic";
      singer = String(body.singer || "").trim().slice(0, 100);
      genre = String(body.genre || "").trim().slice(0, 100);
      tone = String(body.tone || "").trim().slice(0, 100);
      seconds = Math.max(5, Math.min(300, Math.round(Number(body.seconds) || 30)));
      text = String(body.prompt || "").trim().slice(0, MAX_PROMPT);
    }

    await connectDB();
    await recoverStaleJobs();
    const user = await User.findById(session.id);
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    let models = await routeModels({ task: kind, plan: user.plan, planFallback: true });
    if (kind === "voice") {
      models = models.filter((m) => m.provider === "elevenlabs");
      if (!models.length) {
        throw new JobError(
          "Voice-over needs an ElevenLabs key. Ask the admin to add it under API Keys.",
          503,
          "no_voice_provider"
        );
      }
    }
    const aiMusic = kind === "music" && models[0].provider !== "mock";
    if (aiMusic && text.length < 3) {
      return NextResponse.json({ error: "Describe the music you want, e.g. “calm lo-fi beat for a travel vlog”." }, { status: 400 });
    }
    const estimate = estimateCredits(models, seconds);

    const { job, duplicate } = await startJob({
      userId: session.id,
      task: kind,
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

    const genId = new mongoose.Types.ObjectId();
    file = audioFile(session.id, `${genId}.${kind === "voice" || aiMusic ? "mp3" : "m4a"}`);

    const routed = await runRouted({
      models,
      maxAttempts: job.maxAttempts,
      timeoutMs: 110_000,
      beat: () => heartbeat(jobId!),
      run: async (m) => {
        if (kind === "voice") {
          const key = await getKey("ELEVENLABS_API_KEY");
          const cloneVoice = await resolveOwnedVoiceId(session.id, typeof body.cloneId === "string" ? body.cloneId : undefined);
          const voiceId = cloneVoice || (await getKey("ELEVENLABS_VOICE_ID")) || "21m00Tcm4TlvDq8ikWAM";
          await synthesizeSpeech(text, file, key, voiceId, { quality });
        } else {
          const musicPrompt = [text, singer && `vocal style: ${singer}`, genre && `genre: ${genre}`, tone && `vocal delivery: ${tone}`].filter(Boolean).join(", ");
          await generateMusic(m, file, { prompt: musicPrompt, seconds, mood });
        }
      },
    });

    const fin = await finishJob(jobId, {
      actualCredits: billableCredits(routed.model, seconds),
      attempts: routed.attempts,
      latencyMs: routed.latencyMs,
      modelKey: routed.model.key,
      provider: routed.model.provider,
      fallbackFrom: routed.fallbackFrom,
    });

    const gen = await Generation.create({
      _id: genId,
      user: user._id,
      kind: "audio",
      prompt: kind === "voice" ? text : aiMusic ? `Music · ${text}${singer ? ` · ${singer}` : ""}${genre ? ` · ${genre}` : ""}${tone ? ` · ${tone}` : ""}` : `Music · ${mood} · ${seconds}s`,
      model: routed.model.name,
      duration: seconds,
      status: "completed",
      outputs: [`/api/audio/${genId}`],
      creditsUsed: fin.actualCredits,
      mock: routed.model.provider === "mock",
    });
    await GenerationJob.updateOne({ _id: jobId }, { $set: { meta: { generationId: String(gen._id) } } });

    const fresh = await User.findById(session.id).select("credits");
    return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
  } catch (err) {
    if (file) fs.rmSync(file, { force: true });
    if (jobId) {
      const j = await GenerationJob.findById(jobId).select("status");
      if (j && j.status === "running") {
        await failJob(jobId, err instanceof Error ? err.message : "Generation failed", attemptsOf(err));
      }
    }
    return errorResponse(err);
  }
}
