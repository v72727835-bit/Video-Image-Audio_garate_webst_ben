import fs from "fs";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { getKey } from "@/lib/keys";
import { routeModels, estimateCredits, runRouted, attemptsOf, billableCredits, type ModelLean } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";
import { audioFile } from "@/lib/storage";
import { generateMusic } from "@/lib/music";
import { narrationSeconds } from "@/lib/voice";
import { textToSpeech, textToDialogue, soundEffect, TTS_MODELS } from "@/lib/elevenlabs";
import { voiceModelsFor, resolveVoice } from "@/lib/audioTools";
import { runInBackground } from "@/lib/background";

export const maxDuration = 300;

type Kind = "voice" | "music" | "dialogue" | "sfx";
const MOODS = ["cinematic", "calm", "upbeat", "dramatic", "happy", "sad", "romantic", "dark", "energetic", "chill"];
const MAX_CHARS = 5000;
const MAX_PROMPT = 2000;
const MAX_LYRICS = 3000;
/** Price multiplier per second relative to the base voice rate. */
const SFX_RATE = 3;

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const seedOf = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 4294967295 ? n : undefined;
};

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in to generate." }, { status: 401 });

  let jobId: string | null = null;
  let file = "";
  try {
    const body = await req.json();
    const kind: Kind = ["music", "dialogue", "sfx"].includes(body.kind) ? body.kind : "voice";
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined;
    const background = body.async === true;
    const quality: "standard" | "high" = body.quality === "standard" ? "standard" : "high";
    const languageCode = /^[a-z]{2,3}$/.test(String(body.languageCode || "")) ? String(body.languageCode) : undefined;
    const seed = seedOf(body.seed);

    // ---- validate + size the request per tool ----
    let units = 0; // billable seconds (already scaled for the tool)
    let label = "";
    let text = "";
    let lines: { text: string; voiceId?: string; cloneId?: string }[] = [];
    let seconds = 0;
    const ttsModel = TTS_MODELS.find((m) => m.id === body.modelId) || TTS_MODELS[1];

    if (kind === "voice") {
      text = str(body.text, MAX_CHARS + 1);
      if (text.length < 3) return NextResponse.json({ error: "Write the text you want narrated." }, { status: 400 });
      if (text.length > MAX_CHARS) {
        return NextResponse.json({ error: `Keep it under ${MAX_CHARS} characters per voice-over.` }, { status: 400 });
      }
      seconds = narrationSeconds(text);
      units = Math.max(1, seconds * ttsModel.rate);
      label = text;
    } else if (kind === "dialogue") {
      const raw: unknown[] = Array.isArray(body.lines) ? body.lines.slice(0, 40) : [];
      lines = raw
        .map((l) => {
          const o = (l || {}) as Record<string, unknown>;
          return { text: str(o.text, 2000), voiceId: typeof o.voiceId === "string" ? o.voiceId : undefined, cloneId: typeof o.cloneId === "string" ? o.cloneId : undefined };
        })
        .filter((l) => l.text.length > 0);
      if (lines.length < 1) return NextResponse.json({ error: "Add at least one line of dialogue." }, { status: 400 });
      const all = lines.map((l) => l.text).join(" ");
      if (all.length > MAX_CHARS) return NextResponse.json({ error: `Keep the whole dialogue under ${MAX_CHARS} characters.` }, { status: 400 });
      seconds = narrationSeconds(all);
      units = seconds;
      label = `Dialogue · ${lines.length} lines · ${all.slice(0, 120)}`;
    } else if (kind === "sfx") {
      text = str(body.prompt, 450);
      if (text.length < 3) return NextResponse.json({ error: "Describe the sound, e.g. “glass shattering on a tiled floor”." }, { status: 400 });
      const d = Number(body.seconds);
      seconds = Number.isFinite(d) && d > 0 ? Math.min(30, Math.max(0.5, d)) : 0; // 0 = let the model decide
      units = Math.ceil((seconds || 5) * SFX_RATE);
      label = `Sound effect · ${text}`;
    } else {
      text = str(body.prompt, MAX_PROMPT);
      seconds = Math.max(10, Math.min(600, Math.round(Number(body.seconds) || 30)));
      units = seconds;
    }

    await connectDB();
    await recoverStaleJobs();
    const user = await User.findById(session.id);
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    let models: ModelLean[];
    if (kind === "music") {
      models = await routeModels({ task: "music", plan: user.plan, planFallback: true });
    } else {
      models = await voiceModelsFor(user.plan);
    }

    // ---- music: build the composer prompt from the structured fields ----
    const aiMusic = kind === "music" && models[0].provider !== "mock";
    const instrumental = body.instrumental === true;
    const mood = MOODS.includes(body.mood) ? body.mood : "cinematic";
    if (kind === "music") {
      const lyrics = instrumental ? "" : str(body.lyrics, MAX_LYRICS);
      const parts = [
        text,
        str(body.genre, 100) && `genre: ${str(body.genre, 100)}`,
        body.mood && `mood: ${mood}`,
        str(body.instruments, 200) && `instruments: ${str(body.instruments, 200)}`,
        Number(body.bpm) >= 40 && Number(body.bpm) <= 220 && `tempo: ${Math.round(Number(body.bpm))} BPM`,
        str(body.musicalKey, 30) && `key: ${str(body.musicalKey, 30)}`,
        !instrumental && str(body.singer, 100) && `vocal style: ${str(body.singer, 100)}`,
        !instrumental && str(body.vocalLanguage, 40) && `sung in ${str(body.vocalLanguage, 40)}`,
        !instrumental && str(body.tone, 100) && `vocal delivery: ${str(body.tone, 100)}`,
        str(body.structure, 200) && `structure: ${str(body.structure, 200)}`,
        instrumental && "instrumental only, no vocals",
      ].filter(Boolean) as string[];
      text = parts.join(", ");
      if (lyrics) text = `${text}\n\nLyrics:\n${lyrics}`;
      if (aiMusic && parts.length === 0) {
        return NextResponse.json({ error: "Describe the music you want, e.g. “calm lo-fi beat for a travel vlog”." }, { status: 400 });
      }
      label = aiMusic ? `Music · ${parts.join(" · ").slice(0, 200)}` : `Music · ${mood} · ${seconds}s`;
    }

    const estimate = estimateCredits(models, units);
    const { job, duplicate } = await startJob({
      userId: session.id,
      task: kind === "music" ? "music" : "voice",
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
      if (background && job.status === "running") return NextResponse.json({ jobId, status: "running" }, { status: 202 });
      return NextResponse.json({ error: "This request is already being processed.", code: "duplicate" }, { status: 409 });
    }

    const genId = new mongoose.Types.ObjectId();
    file = audioFile(session.id, `${genId}.${kind === "music" && !aiMusic ? "m4a" : "mp3"}`);
    const out = file;
    const id = jobId;

    const work = async () => {
      const key = kind === "music" ? "" : await getKey("ELEVENLABS_API_KEY");
      let modelLabel = "";
      const routed = await runRouted({
        models,
        maxAttempts: job.maxAttempts,
        timeoutMs: kind === "music" ? 290_000 : 170_000,
        beat: () => heartbeat(id),
        run: async (m) => {
          if (kind === "voice") {
            const voiceId = await resolveVoice(session.id, key, { voiceId: body.voiceId, cloneId: body.cloneId });
            await textToSpeech(text, out, key, voiceId, {
              modelId: ttsModel.id,
              languageCode,
              settings: body.settings,
              quality,
              seed,
              style: str(body.style, 80) || undefined,
            });
            modelLabel = `ElevenLabs ${ttsModel.id}`;
          } else if (kind === "dialogue") {
            const resolved = [];
            for (const l of lines) resolved.push({ text: l.text, voiceId: await resolveVoice(session.id, key, l) });
            await textToDialogue(resolved, out, key, { languageCode, stability: body.stability, quality, seed });
            modelLabel = "ElevenLabs eleven_v3 dialogue";
          } else if (kind === "sfx") {
            await soundEffect(text, out, key, { durationSec: seconds || null, promptInfluence: body.promptInfluence, loop: body.loop === true, quality });
            modelLabel = "ElevenLabs sound effects";
          } else {
            await generateMusic(m, out, { prompt: text, seconds, mood, instrumental, quality, seed });
            modelLabel = m.name;
          }
        },
      });

      const fin = await finishJob(id, {
        actualCredits: billableCredits(routed.model, units),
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
        prompt: label,
        model: modelLabel || routed.model.name,
        duration: Math.round(seconds || 5),
        status: "completed",
        outputs: [`/api/audio/${genId}`],
        creditsUsed: fin.actualCredits,
        mock: routed.model.provider === "mock",
      });
      await GenerationJob.updateOne({ _id: id }, { $set: { meta: { generationId: String(gen._id) } } });
      return gen;
    };

    if (background) {
      runInBackground(id, work, () => fs.rmSync(out, { force: true }));
      return NextResponse.json({ jobId: id, status: "running" }, { status: 202 });
    }
    const gen = await work();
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
