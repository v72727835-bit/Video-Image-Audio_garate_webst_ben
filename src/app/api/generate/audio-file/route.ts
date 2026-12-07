import fs from "fs";
import crypto from "crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { getKey } from "@/lib/keys";
import { estimateCredits, runRouted, attemptsOf, billableCredits } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";
import { audioFile } from "@/lib/storage";
import { probe } from "@/lib/media";
import { voiceChanger, isolateVoice, speechToText } from "@/lib/elevenlabs";
import { voiceModelsFor, resolveVoice } from "@/lib/audioTools";
import { runInBackground } from "@/lib/background";

export const maxDuration = 300;

type Tool = "changer" | "isolate" | "transcribe";
const MAX_BYTES = 50 * 1024 * 1024;
/** Longest input each tool accepts, in seconds. */
const MAX_SEC: Record<Tool, number> = { changer: 300, isolate: 900, transcribe: 3600 };
/** Billable seconds per input second, relative to the base voice rate. */
const RATE: Record<Tool, number> = { changer: 1, isolate: 1, transcribe: 0.25 };
const NAMES: Record<Tool, string> = { changer: "Voice changer", isolate: "Voice isolator", transcribe: "Speech to text" };

/**
 * File-based ElevenLabs tools (multipart upload):
 *   tool=changer     speech-to-speech into another voice
 *   tool=isolate     strip music / noise, keep the voice
 *   tool=transcribe  speech to text (+ SRT subtitles, speaker labels)
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in to generate." }, { status: 401 });

  let jobId: string | null = null;
  let tmp = "";
  try {
    const form = await req.formData();
    const toolRaw = String(form.get("tool") || "");
    const tool: Tool | null = toolRaw === "changer" || toolRaw === "isolate" || toolRaw === "transcribe" ? toolRaw : null;
    if (!tool) return NextResponse.json({ error: "Unknown audio tool." }, { status: 400 });
    const upload = form.get("file");
    if (!upload || typeof upload === "string") return NextResponse.json({ error: "Upload an audio or video file." }, { status: 400 });
    const f = upload as File;
    if (f.size > MAX_BYTES) return NextResponse.json({ error: "The file is too large (max 50 MB)." }, { status: 413 });
    const filename = (f.name || "input.mp3").replace(/[^\w.\-]+/g, "_").slice(-80);
    const ext = (filename.split(".").pop() || "").toLowerCase();
    if (!["mp3", "wav", "m4a", "ogg", "webm", "mp4", "aac", "flac", "mov", "opus"].includes(ext)) {
      return NextResponse.json({ error: "Use an MP3, WAV, M4A, OGG, WEBM, FLAC or MP4 file." }, { status: 400 });
    }
    const bytes = Buffer.from(await f.arrayBuffer());
    const background = String(form.get("async") || "") === "true";
    const idempotencyKey = String(form.get("idempotencyKey") || "") || undefined;
    const quality: "standard" | "high" = form.get("quality") === "standard" ? "standard" : "high";
    const languageCode = /^[a-z]{2,3}$/.test(String(form.get("languageCode") || "")) ? String(form.get("languageCode")) : undefined;

    // Measure the input so the price matches its real length.
    tmp = audioFile(session.id, `in-${crypto.randomUUID()}.${ext}`);
    fs.writeFileSync(tmp, bytes);
    let seconds = 0;
    try {
      const info = await probe(tmp);
      seconds = info.duration;
      if (!info.hasAudio) return NextResponse.json({ error: "That file has no audio track." }, { status: 400 });
    } catch {
      return NextResponse.json({ error: "That file could not be read as audio." }, { status: 400 });
    } finally {
      fs.rmSync(tmp, { force: true });
      tmp = "";
    }
    if (seconds < 0.3) return NextResponse.json({ error: "The audio is too short." }, { status: 400 });
    if (seconds > MAX_SEC[tool]) {
      return NextResponse.json({ error: `${NAMES[tool]} accepts up to ${Math.round(MAX_SEC[tool] / 60)} minutes of audio.` }, { status: 400 });
    }
    const units = Math.max(1, Math.ceil(seconds * RATE[tool]));

    await connectDB();
    await recoverStaleJobs();
    const user = await User.findById(session.id);
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const models = await voiceModelsFor(user.plan);

    const { job, duplicate } = await startJob({
      userId: session.id,
      task: "voice",
      estimate: estimateCredits(models, units),
      provider: models[0].provider,
      modelKey: models[0].key,
      idempotencyKey,
    });
    jobId = String(job._id);
    if (duplicate) {
      if (job.status === "running") return NextResponse.json({ jobId, status: "running" }, { status: 202 });
      return NextResponse.json({ error: "This request was already processed.", code: "duplicate" }, { status: 409 });
    }

    const id = jobId;
    const genId = new mongoose.Types.ObjectId();
    const out = audioFile(session.id, `${genId}.mp3`);
    const input = { bytes, filename };

    const work = async () => {
      const key = await getKey("ELEVENLABS_API_KEY");
      let transcript: Awaited<ReturnType<typeof speechToText>> | null = null;
      const routed = await runRouted({
        models,
        maxAttempts: job.maxAttempts,
        timeoutMs: 280_000,
        beat: () => heartbeat(id),
        run: async () => {
          if (tool === "changer") {
            const voiceId = await resolveVoice(session.id, key, { voiceId: form.get("voiceId"), cloneId: form.get("cloneId") });
            let settings: Record<string, unknown> | undefined;
            try {
              settings = JSON.parse(String(form.get("settings") || "null")) || undefined;
            } catch {
              settings = undefined;
            }
            await voiceChanger(input, voiceId, out, key, {
              removeBackgroundNoise: form.get("removeNoise") === "true",
              settings,
              quality,
            });
          } else if (tool === "isolate") {
            await isolateVoice(input, out, key);
          } else {
            transcript = await speechToText(input, key, {
              languageCode,
              diarize: form.get("diarize") === "true",
              numSpeakers: Number(form.get("numSpeakers")) || undefined,
              tagAudioEvents: form.get("tagEvents") !== "false",
            });
          }
        },
      });

      const fin = await finishJob(id, {
        actualCredits: billableCredits(routed.model, units),
        attempts: routed.attempts,
        latencyMs: routed.latencyMs,
        modelKey: routed.model.key,
        provider: routed.model.provider,
      });

      if (tool === "transcribe") {
        const result = { ...(transcript as unknown as Record<string, unknown>), seconds: Math.round(seconds), creditsUsed: fin.actualCredits };
        await GenerationJob.updateOne({ _id: id }, { $set: { meta: { result } } });
        return { result };
      }
      const gen = await Generation.create({
        _id: genId,
        user: user._id,
        kind: "audio",
        prompt: `${NAMES[tool]} · ${f.name || filename}`.slice(0, 300),
        model: tool === "changer" ? "ElevenLabs voice changer" : "ElevenLabs voice isolator",
        duration: Math.round(seconds),
        status: "completed",
        outputs: [`/api/audio/${genId}`],
        creditsUsed: fin.actualCredits,
        mock: false,
      });
      await GenerationJob.updateOne({ _id: id }, { $set: { meta: { generationId: String(gen._id) } } });
      return { gen };
    };

    if (background) {
      runInBackground(id, work, () => fs.rmSync(out, { force: true }));
      return NextResponse.json({ jobId: id, status: "running" }, { status: 202 });
    }
    const r = await work();
    const fresh = await User.findById(session.id).select("credits");
    return NextResponse.json({
      generation: "gen" in r && r.gen ? toGeneration(r.gen) : null,
      result: "result" in r ? r.result : null,
      credits: fresh?.credits ?? 0,
    });
  } catch (err) {
    if (tmp) fs.rmSync(tmp, { force: true });
    if (jobId) {
      const j = await GenerationJob.findById(jobId).select("status");
      if (j && j.status === "running") {
        await failJob(jobId, err instanceof Error ? err.message : "Generation failed", attemptsOf(err));
      }
    }
    return errorResponse(err);
  }
}
