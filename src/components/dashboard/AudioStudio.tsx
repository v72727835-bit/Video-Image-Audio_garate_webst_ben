"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Mic,
  Music2,
  Loader2,
  Wand2,
  AlertCircle,
  Download,
  Info,
  Users,
  Zap,
  Repeat,
  Waves,
  FileText,
  Plus,
  Trash2,
  Play,
  Pause,
  Upload,
  Copy,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setCredits } from "@/store/slices/authSlice";
import { type Generation, postAndWait, waitForJob } from "@/store/slices/studioSlice";
import { cn } from "@/lib/cn";

type Mode = "voice" | "dialogue" | "music" | "sfx" | "changer" | "isolate" | "transcribe";

interface Voice {
  id: string;
  name: string;
  category: string;
  gender: string;
  accent: string;
  age: string;
  description: string;
  useCase: string;
  previewUrl: string;
}
interface Clone {
  id: string;
  name: string;
}
interface Transcript {
  text: string;
  languageCode: string;
  segments: { speaker: string; start: number; end: number; text: string }[];
  srt: string;
  seconds: number;
  creditsUsed: number;
}

const TABS: { id: Mode; label: string; icon: typeof Mic; blurb: string }[] = [
  { id: "voice", label: "Voice-over", icon: Mic, blurb: "Text to lifelike speech in 30+ languages." },
  { id: "dialogue", label: "Dialogue", icon: Users, blurb: "Multi-speaker conversations with emotion (Eleven v3)." },
  { id: "music", label: "Music", icon: Music2, blurb: "Full songs or instrumentals from a description and lyrics." },
  { id: "sfx", label: "Sound Effects", icon: Zap, blurb: "Any sound effect from text — up to 30 seconds, loopable." },
  { id: "changer", label: "Voice Changer", icon: Repeat, blurb: "Re-voice a recording while keeping its emotion and timing." },
  { id: "isolate", label: "Voice Isolator", icon: Waves, blurb: "Remove music, noise and echo — keep a clean voice." },
  { id: "transcribe", label: "Speech to Text", icon: FileText, blurb: "Transcribe audio/video with speaker labels and subtitles." },
];

const MOODS = ["cinematic", "calm", "upbeat", "dramatic", "happy", "sad", "romantic", "dark", "energetic", "chill"];
const LENGTHS = [15, 30, 60, 120, 180, 300, 600];
const MUSIC_IDEAS = [
  "Calm lo-fi beat for a travel vlog, soft piano and warm vinyl crackle",
  "Epic cinematic trailer build-up with deep drums and strings",
  "Upbeat Bollywood dance track with dhol and synths",
  "Soulful acoustic love song with gentle guitar",
];
const SFX_IDEAS = [
  "Glass shattering on a tiled floor",
  "Heavy rain on a tin roof with distant thunder",
  "Futuristic UI whoosh transition",
  "Crowd cheering in a stadium",
];
const V3_TAGS = ["[whispers]", "[laughs]", "[sighs]", "[excited]", "[sad]", "[angry]", "[sarcastic]", "[curious]", "[shouts]"];
const MAX_CHARS = 5000;
const SFX_RATE = 3;
const FILE_RATE: Record<string, number> = { changer: 1, isolate: 1, transcribe: 0.25 };
const narrationSeconds = (t: string) => Math.max(2, Math.ceil(t.trim().split(/\s+/).filter(Boolean).length / 2.5));

export function AudioStudio() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);

  const [mode, setMode] = useState<Mode>("voice");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Generation[]>([]);
  const [quote, setQuote] = useState<{ credits: number; model: string; provider: string } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // library
  const [voices, setVoices] = useState<Voice[]>([]);
  const [clones, setClones] = useState<Clone[]>([]);
  const [models, setModels] = useState<{ id: string; name: string; rate: number }[]>([]);
  const [languages, setLanguages] = useState<{ code: string; name: string }[]>([]);
  const [libWarning, setLibWarning] = useState("");

  // shared voice controls
  const [voice, setVoice] = useState(""); // "" = default, "clone:<id>" or ElevenLabs voice id
  const [modelId, setModelId] = useState("eleven_multilingual_v2");
  const [languageCode, setLanguageCode] = useState("");
  const [stability, setStability] = useState(0.5);
  const [similarity, setSimilarity] = useState(0.75);
  const [styleExag, setStyleExag] = useState(0.3);
  const [speed, setSpeed] = useState(1);
  const [speakerBoost, setSpeakerBoost] = useState(true);
  const [quality, setQuality] = useState<"standard" | "high">("high");
  const [seed, setSeed] = useState("");

  // voice-over
  const [text, setText] = useState("");
  // dialogue
  const [lines, setLines] = useState<{ voice: string; text: string }[]>([
    { voice: "", text: "" },
    { voice: "", text: "" },
  ]);
  // music
  const [prompt, setPrompt] = useState("");
  const [genre, setGenre] = useState("");
  const [mood, setMood] = useState("cinematic");
  const [instruments, setInstruments] = useState("");
  const [bpm, setBpm] = useState("");
  const [musicalKey, setMusicalKey] = useState("");
  const [instrumental, setInstrumental] = useState(false);
  const [singer, setSinger] = useState("");
  const [vocalLanguage, setVocalLanguage] = useState("");
  const [tone, setTone] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [structure, setStructure] = useState("");
  const [seconds, setSeconds] = useState(30);
  // sfx
  const [sfxPrompt, setSfxPrompt] = useState("");
  const [sfxAuto, setSfxAuto] = useState(true);
  const [sfxSeconds, setSfxSeconds] = useState(5);
  const [promptInfluence, setPromptInfluence] = useState(0.3);
  const [loop, setLoop] = useState(false);
  // file tools
  const [file, setFile] = useState<File | null>(null);
  const [fileSec, setFileSec] = useState(0);
  const [removeNoise, setRemoveNoise] = useState(false);
  const [diarize, setDiarize] = useState(false);
  const [numSpeakers, setNumSpeakers] = useState("");
  const [tagEvents, setTagEvents] = useState(true);
  const [transcript, setTranscript] = useState<Transcript | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/generations?kind=audio");
    if (r.ok) setItems((await r.json()).items);
  }, []);
  useEffect(() => {
    load();
    fetch("/api/voices")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setVoices(d.voices || []);
        setClones((d.clones || []).map((c: Clone) => ({ id: c.id, name: c.name })));
        setModels(d.models || []);
        setLanguages(d.languages || []);
        setLibWarning(d.warning || "");
      })
      .catch(() => undefined);
  }, [load]);

  // When a file is picked, measure its length in the browser to price it.
  useEffect(() => {
    if (!file) {
      setFileSec(0);
      return;
    }
    const url = URL.createObjectURL(file);
    const el = document.createElement(file.type.startsWith("video") ? "video" : "audio");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      setFileSec(Number.isFinite(el.duration) ? el.duration : 0);
      URL.revokeObjectURL(url);
    };
    el.onerror = () => URL.revokeObjectURL(url);
    el.src = url;
  }, [file]);

  const rate = models.find((m) => m.id === modelId)?.rate ?? 1;
  const dialogueText = lines.map((l) => l.text).join(" ");
  const units = useMemo(() => {
    switch (mode) {
      case "voice":
        return Math.max(1, Math.ceil(narrationSeconds(text || "x") * rate));
      case "dialogue":
        return narrationSeconds(dialogueText || "x");
      case "music":
        return seconds;
      case "sfx":
        return Math.ceil((sfxAuto ? 5 : sfxSeconds) * SFX_RATE);
      default:
        return Math.max(1, Math.ceil((fileSec || 1) * FILE_RATE[mode]));
    }
  }, [mode, text, rate, dialogueText, seconds, sfxAuto, sfxSeconds, fileSec]);

  const task = mode === "music" ? "music" : "voice";
  useEffect(() => {
    let live = true;
    fetch(`/api/estimate?task=${task}&units=${units}`)
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (!live) return;
        setQuote(ok ? d : null);
        setQuoteError(ok ? null : d.error || null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [task, units, user?.plan]);

  const voiceUnavailable = mode !== "music" && quote?.provider === "mock";
  const aiMusic = mode === "music" && !!quote && quote.provider !== "mock";
  const isFileTool = mode === "changer" || mode === "isolate" || mode === "transcribe";

  const ready = (() => {
    if (busy || !quote || voiceUnavailable) return false;
    switch (mode) {
      case "voice":
        return text.trim().length >= 3 && text.length <= MAX_CHARS;
      case "dialogue":
        return lines.some((l) => l.text.trim()) && dialogueText.length <= MAX_CHARS;
      case "music":
        return !aiMusic || [prompt, genre, instruments, lyrics, singer].some((v) => v.trim().length >= 2);
      case "sfx":
        return sfxPrompt.trim().length >= 3;
      default:
        return !!file;
    }
  })();

  const voiceRef = (v: string) =>
    v.startsWith("clone:") ? { cloneId: v.slice(6) } : v ? { voiceId: v } : {};
  const settings = { stability, similarity_boost: similarity, style: styleExag, speed, use_speaker_boost: speakerBoost };
  const seedNum = seed.trim() ? Number(seed) : undefined;

  async function generate() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    setElapsed(0);
    const t0 = Date.now();
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    try {
      let data: { generation?: Generation | null; credits?: number; result?: unknown };
      const idempotencyKey = crypto.randomUUID();
      if (isFileTool) {
        const fd = new FormData();
        fd.append("tool", mode);
        fd.append("file", file!);
        fd.append("async", "true");
        fd.append("idempotencyKey", idempotencyKey);
        fd.append("quality", quality);
        if (languageCode) fd.append("languageCode", languageCode);
        const vr = voiceRef(voice);
        if (vr.cloneId) fd.append("cloneId", vr.cloneId);
        if (vr.voiceId) fd.append("voiceId", vr.voiceId);
        fd.append("settings", JSON.stringify(settings));
        fd.append("removeNoise", String(removeNoise));
        fd.append("diarize", String(diarize));
        if (numSpeakers) fd.append("numSpeakers", numSpeakers);
        fd.append("tagEvents", String(tagEvents));
        const res = await fetch("/api/generate/audio-file", { method: "POST", body: fd });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || "Upload failed");
        data = res.status === 202 && d.jobId ? await waitForJob(d.jobId) : d;
      } else {
        const common = { kind: mode, quality, languageCode: languageCode || undefined, seed: seedNum, idempotencyKey };
        const payload: Record<string, unknown> =
          mode === "voice"
            ? { ...common, text, modelId, settings, ...voiceRef(voice) }
            : mode === "dialogue"
              ? { ...common, stability, lines: lines.filter((l) => l.text.trim()).map((l) => ({ text: l.text, ...voiceRef(l.voice) })) }
              : mode === "sfx"
                ? { ...common, prompt: sfxPrompt, seconds: sfxAuto ? 0 : sfxSeconds, promptInfluence, loop }
                : {
                    ...common,
                    prompt,
                    genre,
                    mood,
                    instruments,
                    bpm: bpm ? Number(bpm) : undefined,
                    musicalKey,
                    instrumental,
                    singer,
                    vocalLanguage,
                    tone,
                    lyrics,
                    structure,
                    seconds,
                  };
        data = await postAndWait("/api/generate/audio", payload);
      }
      if (typeof data.credits === "number") dispatch(setCredits(data.credits));
      if (data.generation) setItems((p) => [data.generation as Generation, ...p]);
      if (mode === "transcribe" && data.result) setTranscript(data.result as Transcript);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      clearInterval(timer);
      setBusy(false);
    }
  }

  const tab = TABS.find((t) => t.id === mode)!;
  const actionLabel: Record<Mode, string> = {
    voice: "Generate voice-over",
    dialogue: "Generate dialogue",
    music: aiMusic ? "Compose music" : "Generate music",
    sfx: "Generate sound",
    changer: "Change voice",
    isolate: "Isolate voice",
    transcribe: "Transcribe",
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Voice &amp; Music</h1>
        <p className="mt-1.5 text-sm text-muted">Every ElevenLabs audio tool in one place — voices, dialogue, songs, sound effects and audio clean-up.</p>
      </div>

      <div className="card p-5 sm:p-6">
        <div className="-mx-1 flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setMode(t.id);
                setError(null);
              }}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-all",
                mode === t.id ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "text-muted hover:text-ink-soft"
              )}
            >
              <t.icon className="h-4 w-4" /> {t.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">{tab.blurb}</p>

        {/* ---------------- VOICE-OVER ---------------- */}
        {mode === "voice" && (
          <div className="mt-4 space-y-4">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              maxLength={MAX_CHARS}
              placeholder="Type or paste the script you want narrated…"
              className="w-full resize-y rounded-xl border border-line bg-base/60 p-4 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-faint">
              {modelId === "eleven_v3" ? (
                <div className="flex flex-wrap gap-1">
                  {V3_TAGS.map((t) => (
                    <button key={t} type="button" onClick={() => setText((p) => `${p}${p && !p.endsWith(" ") ? " " : ""}${t} `)} className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-muted hover:text-ink-soft">
                      {t}
                    </button>
                  ))}
                </div>
              ) : (
                <span>Tip: Eleven v3 supports emotion tags like [whispers] or [laughs].</span>
              )}
              <span>
                {text.length}/{MAX_CHARS} · about {narrationSeconds(text || "x")}s of speech
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <VoicePicker label="Voice" value={voice} onChange={setVoice} voices={voices} clones={clones} />
              <Select label="Model" value={modelId} onChange={setModelId} options={models.map((m) => ({ value: m.id, label: m.name }))} />
              <Select label="Language" value={languageCode} onChange={setLanguageCode} options={languages.map((l) => ({ value: l.code, label: l.name }))} />
            </div>
            <VoiceSettingsPanel
              {...{ stability, setStability, similarity, setSimilarity, styleExag, setStyleExag, speed, setSpeed, speakerBoost, setSpeakerBoost }}
              v3={modelId === "eleven_v3"}
            />
          </div>
        )}

        {/* ---------------- DIALOGUE ---------------- */}
        {mode === "dialogue" && (
          <div className="mt-4 space-y-3">
            {lines.map((l, i) => (
              <div key={i} className="grid gap-2 rounded-xl border border-line bg-base/40 p-3 sm:grid-cols-[220px_1fr_auto]">
                <VoicePicker label={`Speaker ${i + 1}`} value={l.voice} onChange={(v) => setLines((p) => p.map((x, j) => (j === i ? { ...x, voice: v } : x)))} voices={voices} clones={clones} compact />
                <textarea
                  value={l.text}
                  onChange={(e) => setLines((p) => p.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  rows={2}
                  placeholder={i % 2 ? "[laughs] No way, really?" : "[excited] You won't believe what happened today!"}
                  className="w-full resize-y rounded-lg border border-line bg-base/60 p-2.5 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50"
                />
                <button type="button" onClick={() => setLines((p) => p.filter((_, j) => j !== i))} disabled={lines.length <= 1} className="self-start rounded-lg p-2 text-faint hover:text-danger disabled:opacity-30" aria-label="Remove line">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" onClick={() => setLines((p) => [...p, { voice: p[p.length - 2]?.voice || "", text: "" }])} disabled={lines.length >= 40} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs text-ink-soft hover:border-brand/40">
                <Plus className="h-3.5 w-3.5" /> Add line
              </button>
              <span className="text-xs text-faint">{dialogueText.length}/{MAX_CHARS} characters · up to 10 different voices</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Language" value={languageCode} onChange={setLanguageCode} options={languages.map((l) => ({ value: l.code, label: l.name }))} />
              <Slider label="Delivery" value={stability} onChange={setStability} min={0} max={1} step={0.5} display={stability < 0.25 ? "Creative" : stability > 0.75 ? "Robust" : "Natural"} />
            </div>
          </div>
        )}

        {/* ---------------- MUSIC ---------------- */}
        {mode === "music" && (
          <div className="mt-4 space-y-4">
            {aiMusic ? (
              <>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  maxLength={2000}
                  placeholder="Describe the music — what it is for, feeling, instruments, story…"
                  className="w-full resize-y rounded-xl border border-line bg-base/60 p-4 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
                />
                <div className="flex flex-wrap gap-2">
                  {MUSIC_IDEAS.map((i) => (
                    <button key={i} type="button" onClick={() => setPrompt(i)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted hover:border-brand/40 hover:text-ink-soft">
                      {i.length > 44 ? i.slice(0, 44) + "…" : i}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Genre" value={genre} onChange={setGenre} placeholder="pop, lo-fi, devotional, EDM…" />
                  <Select label="Mood" value={mood} onChange={setMood} options={MOODS.map((m) => ({ value: m, label: m }))} />
                  <Field label="Instruments" value={instruments} onChange={setInstruments} placeholder="piano, tabla, strings…" />
                  <Field label="Tempo (BPM)" value={bpm} onChange={(v) => setBpm(v.replace(/[^\d]/g, "").slice(0, 3))} placeholder="e.g. 120" />
                  <Field label="Musical key" value={musicalKey} onChange={setMusicalKey} placeholder="e.g. C minor" />
                  <Field label="Structure" value={structure} onChange={setStructure} placeholder="intro, verse, chorus, outro" />
                </div>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input type="checkbox" checked={instrumental} onChange={(e) => setInstrumental(e.target.checked)} className="accent-brand" />
                  Instrumental only (no vocals)
                </label>
                {!instrumental && (
                  <div className="space-y-3 rounded-xl border border-line bg-base/40 p-3">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Vocal style" value={singer} onChange={setSinger} placeholder="soft female indie vocal" />
                      <Field label="Vocal language" value={vocalLanguage} onChange={setVocalLanguage} placeholder="Hindi, English, Punjabi…" />
                      <Field label="Delivery" value={tone} onChange={setTone} placeholder="soulful, energetic, rap…" />
                    </div>
                    <textarea
                      value={lyrics}
                      onChange={(e) => setLyrics(e.target.value)}
                      rows={5}
                      maxLength={3000}
                      placeholder={"Your lyrics (optional) — leave empty and the AI writes them.\n[Verse]\n…\n[Chorus]\n…"}
                      className="w-full resize-y rounded-lg border border-line bg-base/60 p-3 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50"
                    />
                    <p className="flex items-start gap-2 text-xs text-muted">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                      Describe the vocal qualities you want rather than naming a real singer — cloned celebrity voices are not allowed.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-xs font-medium uppercase tracking-wider text-faint">Mood</p>
                <div className="flex flex-wrap gap-1.5">
                  {MOODS.slice(0, 4).map((m) => (
                    <Chip key={m} active={mood === m} onClick={() => setMood(m)}>
                      {m}
                    </Chip>
                  ))}
                </div>
                <p className="flex max-w-lg items-start gap-2 text-xs text-muted">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  Your plan uses the built-in ambient pad (free). AI songs with vocals, lyrics and genres need the Starter plan or higher.
                </p>
              </div>
            )}
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-faint">Length</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {LENGTHS.map((l) => (
                  <Chip key={l} active={seconds === l} onClick={() => setSeconds(l)}>
                    {l >= 60 ? `${l / 60}m` : `${l}s`}
                  </Chip>
                ))}
                <span className="ml-1 inline-flex items-center gap-1 rounded-lg border border-line bg-base/60 px-2 py-1">
                  <input
                    type="number"
                    min={10}
                    max={600}
                    value={seconds}
                    onChange={(e) => setSeconds(Math.max(10, Math.min(600, Math.round(Number(e.target.value) || 10))))}
                    className="w-14 bg-transparent text-center text-xs text-ink outline-none"
                    aria-label="Custom length in seconds"
                  />
                  <span className="text-[11px] text-faint">sec</span>
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-faint">Any length from 10s to 10 minutes.</p>
            </div>
          </div>
        )}

        {/* ---------------- SOUND EFFECTS ---------------- */}
        {mode === "sfx" && (
          <div className="mt-4 space-y-4">
            <textarea
              value={sfxPrompt}
              onChange={(e) => setSfxPrompt(e.target.value)}
              rows={3}
              maxLength={450}
              placeholder="Describe the sound — e.g. footsteps on wet gravel, slow, close-up"
              className="w-full resize-y rounded-xl border border-line bg-base/60 p-4 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
            <div className="flex flex-wrap gap-2">
              {SFX_IDEAS.map((i) => (
                <button key={i} type="button" onClick={() => setSfxPrompt(i)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted hover:border-brand/40 hover:text-ink-soft">
                  {i}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input type="checkbox" checked={sfxAuto} onChange={(e) => setSfxAuto(e.target.checked)} className="accent-brand" />
                  Automatic length
                </label>
                {!sfxAuto && <Slider label="Duration" value={sfxSeconds} onChange={setSfxSeconds} min={0.5} max={30} step={0.5} display={`${sfxSeconds}s`} />}
              </div>
              <Slider label="Prompt influence" value={promptInfluence} onChange={setPromptInfluence} min={0} max={1} step={0.05} display={`${Math.round(promptInfluence * 100)}%`} hint="Higher follows your text more closely, lower is more creative." />
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} className="accent-brand" />
              Seamless loop
            </label>
          </div>
        )}

        {/* ---------------- FILE TOOLS ---------------- */}
        {isFileTool && (
          <div className="mt-4 space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-base/40 px-4 py-8 text-center hover:border-brand/40">
              <Upload className="h-6 w-6 text-brand-light" />
              <span className="text-sm text-ink-soft">{file ? file.name : "Choose an audio or video file"}</span>
              <span className="text-xs text-faint">
                {file
                  ? `${(file.size / 1024 / 1024).toFixed(1)} MB${fileSec ? ` · ${Math.round(fileSec)}s` : ""}`
                  : `MP3, WAV, M4A, OGG, WEBM, MP4 · max 50 MB · up to ${mode === "changer" ? "5 min" : mode === "isolate" ? "15 min" : "60 min"}`}
              </span>
              <input type="file" accept="audio/*,video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
            {mode === "changer" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <VoicePicker label="New voice" value={voice} onChange={setVoice} voices={voices} clones={clones} />
                  <label className="flex items-center gap-2 self-end pb-2 text-sm text-ink-soft">
                    <input type="checkbox" checked={removeNoise} onChange={(e) => setRemoveNoise(e.target.checked)} className="accent-brand" />
                    Remove background noise first
                  </label>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Slider label="Stability" value={stability} onChange={setStability} min={0} max={1} step={0.05} display={`${Math.round(stability * 100)}%`} />
                  <Slider label="Similarity" value={similarity} onChange={setSimilarity} min={0} max={1} step={0.05} display={`${Math.round(similarity * 100)}%`} />
                  <Slider label="Style exaggeration" value={styleExag} onChange={setStyleExag} min={0} max={1} step={0.05} display={`${Math.round(styleExag * 100)}%`} />
                </div>
              </>
            )}
            {mode === "transcribe" && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Select label="Language" value={languageCode} onChange={setLanguageCode} options={languages.map((l) => ({ value: l.code, label: l.name }))} />
                <label className="flex items-center gap-2 self-end pb-2 text-sm text-ink-soft">
                  <input type="checkbox" checked={diarize} onChange={(e) => setDiarize(e.target.checked)} className="accent-brand" />
                  Label speakers
                </label>
                {diarize ? (
                  <Field label="Number of speakers (optional)" value={numSpeakers} onChange={(v) => setNumSpeakers(v.replace(/[^\d]/g, "").slice(0, 2))} placeholder="auto" />
                ) : (
                  <label className="flex items-center gap-2 self-end pb-2 text-sm text-ink-soft">
                    <input type="checkbox" checked={tagEvents} onChange={(e) => setTagEvents(e.target.checked)} className="accent-brand" />
                    Tag sounds (laughter, music…)
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        {/* ---------------- quality / advanced ---------------- */}
        {mode !== "transcribe" && mode !== "isolate" && (
          <div className="mt-5 flex flex-wrap items-end gap-6">
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-faint">Audio quality</p>
              <div className="flex gap-1.5">
                <Chip active={quality === "standard"} onClick={() => setQuality("standard")}>Standard · 128k</Chip>
                <Chip active={quality === "high"} onClick={() => setQuality("high")}>High · 192k</Chip>
              </div>
            </div>
            {(mode === "voice" || mode === "dialogue" || mode === "music") && (
              <Field label="Seed (optional, for repeatable results)" value={seed} onChange={(v) => setSeed(v.replace(/[^\d]/g, "").slice(0, 10))} placeholder="random" />
            )}
          </div>
        )}

        {voiceUnavailable && (
          <p className="mt-4 flex items-center gap-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-sm text-amber">
            <AlertCircle className="h-4 w-4 shrink-0" /> This tool needs the Starter plan or higher (and an ElevenLabs key set by the admin).
          </p>
        )}
        {libWarning && mode !== "music" && mode !== "sfx" && mode !== "isolate" && mode !== "transcribe" && (
          <p className="mt-3 text-xs text-amber">Voice list unavailable: {libWarning}. The default voice will be used.</p>
        )}

        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted">
            Cost <span className="font-semibold text-ink-soft">{quote && !voiceUnavailable ? `${quote.credits} cr` : "—"}</span>
            {quote && !voiceUnavailable && <span className="ml-1.5 text-faint">· {quote.model}</span>}
            {isFileTool && !file && <span className="ml-1.5 text-faint">· priced by file length</span>}
          </span>
          <button
            type="button"
            onClick={generate}
            disabled={!ready}
            className="btn-sheen inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.9)] transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Working… {elapsed > 0 ? `${elapsed}s` : ""}
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" /> {actionLabel[mode]}
              </>
            )}
          </button>
        </div>

        {(error || quoteError) && !voiceUnavailable && (
          <p className="mt-4 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error || quoteError}
          </p>
        )}
        {user && <p className="mt-3 text-xs text-faint">Balance: {user.credits.toLocaleString()} credits</p>}
      </div>

      {mode === "transcribe" && transcript && <TranscriptCard t={transcript} />}

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Your audio</h2>
        {items.length === 0 ? (
          <div className="card px-6 py-10 text-center text-sm text-muted">Nothing yet — generate your first clip above.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {items.map((g) => (
              <div key={g._id} className="card p-4">
                <p className="line-clamp-2 text-sm text-ink-soft">{g.prompt}</p>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <audio controls preload="none" src={g.outputs[0]} className="mt-3 w-full" />
                <div className="mt-3 flex items-center justify-between text-xs text-faint">
                  <span>
                    {g.model} · {g.creditsUsed ?? 0} cr · {new Date(g.createdAt).toLocaleDateString()}
                  </span>
                  <a href={`${g.outputs[0]}?download=1`} download className="inline-flex items-center gap-1 text-brand-light hover:text-brand">
                    <Download className="h-3.5 w-3.5" /> Save
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- pieces ---------------- */

function TranscriptCard({ t }: { t: Transcript }) {
  const download = (name: string, body: string) => {
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-faint">
          Transcript · {t.languageCode || "auto"} · {t.seconds}s · {t.creditsUsed} cr
        </h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => navigator.clipboard?.writeText(t.text)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs text-ink-soft hover:border-brand/40">
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
          <button type="button" onClick={() => download("transcript.txt", t.text)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs text-ink-soft hover:border-brand/40">
            <Download className="h-3.5 w-3.5" /> .txt
          </button>
          <button type="button" onClick={() => download("subtitles.srt", t.srt)} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs text-ink-soft hover:border-brand/40">
            <Download className="h-3.5 w-3.5" /> .srt
          </button>
        </div>
      </div>
      <div className="mt-3 max-h-80 space-y-1.5 overflow-y-auto text-sm text-ink-soft">
        {t.segments.length
          ? t.segments.map((s, i) => (
              <p key={i}>
                <span className="mr-2 font-mono text-[11px] text-faint">{s.start.toFixed(1)}s</span>
                {s.speaker && <span className="mr-1.5 text-brand-light">{s.speaker.replace("speaker_", "Speaker ")}:</span>}
                {s.text}
              </p>
            ))
          : t.text}
      </div>
    </div>
  );
}

function VoicePicker({
  label,
  value,
  onChange,
  voices,
  clones,
  compact,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  voices: Voice[];
  clones: Clone[];
  compact?: boolean;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const current = voices.find((v) => v.id === value);
  const togglePreview = () => {
    if (!current?.previewUrl) return;
    if (playing) {
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    audio.current?.pause();
    audio.current = new Audio(current.previewUrl);
    audio.current.onended = () => setPlaying(false);
    audio.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };
  return (
    <div>
      <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">{label}</label>
      <div className="flex gap-1.5">
        <select
          value={value}
          onChange={(e) => {
            audio.current?.pause();
            setPlaying(false);
            onChange(e.target.value);
          }}
          className="w-full min-w-0 rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50"
        >
          <option value="" className="bg-base">Default voice</option>
          {clones.length > 0 && (
            <optgroup label="My cloned voices" className="bg-base">
              {clones.map((c) => (
                <option key={c.id} value={`clone:${c.id}`} className="bg-base">
                  {c.name}
                </option>
              ))}
            </optgroup>
          )}
          {voices.length > 0 && (
            <optgroup label="Voice library" className="bg-base">
              {voices.map((v) => (
                <option key={v.id} value={v.id} className="bg-base">
                  {v.name}
                  {compact ? "" : [v.gender, v.accent, v.age].filter(Boolean).length ? ` · ${[v.gender, v.accent, v.age].filter(Boolean).join(", ")}` : ""}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {current?.previewUrl && (
          <button type="button" onClick={togglePreview} className="shrink-0 rounded-lg border border-line px-2.5 text-brand-light hover:border-brand/40" aria-label="Preview voice">
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
        )}
      </div>
      {!compact && current?.description && <p className="mt-1 text-[11px] text-faint">{current.description}</p>}
    </div>
  );
}

function VoiceSettingsPanel(p: {
  stability: number;
  setStability: (v: number) => void;
  similarity: number;
  setSimilarity: (v: number) => void;
  styleExag: number;
  setStyleExag: (v: number) => void;
  speed: number;
  setSpeed: (v: number) => void;
  speakerBoost: boolean;
  setSpeakerBoost: (v: boolean) => void;
  v3: boolean;
}) {
  return (
    <div className="grid gap-4 rounded-xl border border-line bg-base/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
      {p.v3 ? (
        <Slider label="Delivery" value={p.stability} onChange={p.setStability} min={0} max={1} step={0.5} display={p.stability < 0.25 ? "Creative" : p.stability > 0.75 ? "Robust" : "Natural"} />
      ) : (
        <Slider label="Stability" value={p.stability} onChange={p.setStability} min={0} max={1} step={0.05} display={`${Math.round(p.stability * 100)}%`} hint="Lower = more expressive, higher = more consistent." />
      )}
      <Slider label="Similarity" value={p.similarity} onChange={p.setSimilarity} min={0} max={1} step={0.05} display={`${Math.round(p.similarity * 100)}%`} />
      <Slider label="Style exaggeration" value={p.styleExag} onChange={p.setStyleExag} min={0} max={1} step={0.05} display={`${Math.round(p.styleExag * 100)}%`} />
      <Slider label="Speed" value={p.speed} onChange={p.setSpeed} min={0.7} max={1.2} step={0.05} display={`${p.speed.toFixed(2)}×`} />
      <label className="flex items-center gap-2 text-sm text-ink-soft sm:col-span-2 lg:col-span-4">
        <input type="checkbox" checked={p.speakerBoost} onChange={(e) => p.setSpeakerBoost(e.target.checked)} className="accent-brand" />
        Speaker boost (closer to the original voice)
      </label>
    </div>
  );
}

function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step,
  display,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  display: string;
  hint?: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-wide text-faint">
        <span>{label}</span>
        <span className="normal-case text-ink-soft">{display}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-brand" aria-label={label} />
      {hint && <p className="text-[11px] text-faint">{hint}</p>}
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div>
      <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm capitalize text-ink outline-none focus:border-brand/50">
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-base">
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">{label}</label>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50" />
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors",
        active ? "border-brand/50 bg-brand/15 text-brand-light" : "border-line bg-surface text-muted hover:text-ink-soft"
      )}
    >
      {children}
    </button>
  );
}
