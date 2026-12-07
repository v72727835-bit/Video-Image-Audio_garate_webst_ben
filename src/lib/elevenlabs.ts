/**
 * ElevenLabs REST client for every audio tool in Voice & Music.
 *
 *   Text to speech     POST /v1/text-to-speech/{voice_id}
 *   Dialogue           POST /v1/text-to-dialogue            (eleven_v3, multi-speaker)
 *   Music              POST /v1/music                       (lib/music.ts)
 *   Sound effects      POST /v1/sound-generation
 *   Voice changer      POST /v1/voice-changer/{voice_id}    (speech to speech)
 *   Voice isolator     POST /v1/audio-isolation
 *   Speech to text     POST /v1/speech-to-text              (Scribe)
 *   Voices / models    GET  /v2/voices, GET /v1/models
 *
 * Errors keep the provider's own reason (ProviderError) so the user sees why a
 * request was refused (quota, plan, bad voice id …).
 */
import fs from "fs";
import { ProviderError } from "./providers";

const API = "https://api.elevenlabs.io";

export const TTS_MODELS = [
  { id: "eleven_v3", name: "Eleven v3 (most expressive, audio tags)", rate: 1 },
  { id: "eleven_multilingual_v2", name: "Multilingual v2 (stable, 29 languages)", rate: 1 },
  { id: "eleven_turbo_v2_5", name: "Turbo v2.5 (fast, 32 languages)", rate: 0.5 },
  { id: "eleven_flash_v2_5", name: "Flash v2.5 (fastest, lowest cost)", rate: 0.5 },
] as const;
export type TtsModelId = (typeof TTS_MODELS)[number]["id"];

export const OUTPUT_FORMATS = {
  standard: "mp3_44100_128",
  high: "mp3_44100_192",
} as const;

export const LANGUAGES: { code: string; name: string }[] = [
  { code: "", name: "Auto-detect" },
  { code: "en", name: "English" }, { code: "hi", name: "Hindi" }, { code: "bn", name: "Bengali" },
  { code: "ta", name: "Tamil" }, { code: "te", name: "Telugu" }, { code: "mr", name: "Marathi" },
  { code: "gu", name: "Gujarati" }, { code: "kn", name: "Kannada" }, { code: "ml", name: "Malayalam" },
  { code: "pa", name: "Punjabi" }, { code: "ur", name: "Urdu" }, { code: "ar", name: "Arabic" },
  { code: "es", name: "Spanish" }, { code: "fr", name: "French" }, { code: "de", name: "German" },
  { code: "it", name: "Italian" }, { code: "pt", name: "Portuguese" }, { code: "ru", name: "Russian" },
  { code: "ja", name: "Japanese" }, { code: "ko", name: "Korean" }, { code: "zh", name: "Chinese" },
  { code: "id", name: "Indonesian" }, { code: "tr", name: "Turkish" }, { code: "nl", name: "Dutch" },
  { code: "pl", name: "Polish" }, { code: "sv", name: "Swedish" }, { code: "fil", name: "Filipino" },
  { code: "vi", name: "Vietnamese" }, { code: "th", name: "Thai" },
];

export interface VoiceSettings {
  stability?: number; // 0–1
  similarity_boost?: number; // 0–1
  style?: number; // 0–1
  use_speaker_boost?: boolean;
  speed?: number; // 0.7–1.2
}

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/** Sanitise user-supplied voice settings into the ranges the API accepts. */
export function cleanVoiceSettings(v: Partial<VoiceSettings> | undefined): Required<VoiceSettings> {
  return {
    stability: clamp(v?.stability, 0, 1, 0.5),
    similarity_boost: clamp(v?.similarity_boost, 0, 1, 0.75),
    style: clamp(v?.style, 0, 1, 0.3),
    use_speaker_boost: v?.use_speaker_boost !== false,
    speed: clamp(v?.speed, 0.7, 1.2, 1),
  };
}

async function failure(res: Response, label: string): Promise<never> {
  let detail = "";
  try {
    const j = await res.json();
    const d = j?.detail;
    detail = (typeof d === "string" ? d : d?.message || d?.status || j?.message || "") as string;
  } catch {
    /* not JSON */
  }
  throw new ProviderError(
    `ElevenLabs ${label} ${res.status}${detail ? `: ${String(detail).slice(0, 240)}` : ""}`,
    res.status >= 500 || res.status === 429
  );
}

async function postAudio(path: string, key: string, init: { json?: unknown; form?: FormData }, out: string, label: string) {
  const headers: Record<string, string> = { "xi-api-key": key, accept: "audio/mpeg" };
  if (init.json !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers,
    body: init.json !== undefined ? JSON.stringify(init.json) : init.form,
  });
  if (!res.ok) await failure(res, label);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 200) throw new ProviderError(`ElevenLabs ${label} returned an empty file.`, true);
  fs.writeFileSync(out, buf);
}

function audioBlob(bytes: Buffer, filename: string) {
  const ext = (filename.split(".").pop() || "mp3").toLowerCase();
  const mime =
    ext === "wav" ? "audio/wav" : ext === "m4a" ? "audio/mp4" : ext === "ogg" ? "audio/ogg" : ext === "webm" ? "audio/webm" : ext === "mp4" ? "video/mp4" : "audio/mpeg";
  return new Blob([new Uint8Array(bytes)], { type: mime });
}

/* ---------------- Text to speech ---------------- */

export interface TtsOptions {
  modelId?: string;
  languageCode?: string;
  settings?: Partial<VoiceSettings>;
  quality?: "standard" | "high";
  seed?: number;
  /** Legacy: a free-text delivery hint, prepended as an audio tag for v3. */
  style?: string;
}

export async function textToSpeech(text: string, out: string, key: string, voiceId: string, o: TtsOptions = {}) {
  const model = TTS_MODELS.some((m) => m.id === o.modelId) ? o.modelId! : "eleven_multilingual_v2";
  const style = o.style?.trim();
  const body: Record<string, unknown> = {
    text: style && model === "eleven_v3" ? `[${style}] ${text}` : text,
    model_id: model,
    voice_settings: cleanVoiceSettings(o.settings),
  };
  // v3 only takes stability values 0, 0.5 or 1 (Creative / Natural / Robust).
  if (model === "eleven_v3") {
    const s = (body.voice_settings as VoiceSettings).stability ?? 0.5;
    (body.voice_settings as VoiceSettings).stability = s < 0.25 ? 0 : s > 0.75 ? 1 : 0.5;
  }
  if (o.languageCode) body.language_code = o.languageCode;
  if (Number.isInteger(o.seed)) body.seed = o.seed;
  const fmt = OUTPUT_FORMATS[o.quality === "standard" ? "standard" : "high"];
  await postAudio(`/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${fmt}`, key, { json: body }, out, "voice");
}

/* ---------------- Dialogue (multi-speaker, eleven_v3) ---------------- */

export async function textToDialogue(
  lines: { text: string; voiceId: string }[],
  out: string,
  key: string,
  o: { languageCode?: string; stability?: number; quality?: "standard" | "high"; seed?: number } = {}
) {
  const body: Record<string, unknown> = {
    inputs: lines.map((l) => ({ text: l.text, voice_id: l.voiceId })),
    model_id: "eleven_v3",
  };
  if (o.languageCode) body.language_code = o.languageCode;
  if (o.stability !== undefined) {
    const s = o.stability;
    body.settings = { stability: s < 0.25 ? 0 : s > 0.75 ? 1 : 0.5 };
  }
  if (Number.isInteger(o.seed)) body.seed = o.seed;
  const fmt = OUTPUT_FORMATS[o.quality === "standard" ? "standard" : "high"];
  await postAudio(`/v1/text-to-dialogue?output_format=${fmt}`, key, { json: body }, out, "dialogue");
}

/* ---------------- Sound effects ---------------- */

export async function soundEffect(
  text: string,
  out: string,
  key: string,
  o: { durationSec?: number | null; promptInfluence?: number; loop?: boolean; quality?: "standard" | "high" } = {}
) {
  const body: Record<string, unknown> = {
    text,
    model_id: "eleven_text_to_sound_v2",
    prompt_influence: clamp(o.promptInfluence, 0, 1, 0.3),
  };
  if (o.durationSec) body.duration_seconds = clamp(o.durationSec, 0.5, 30, 5);
  if (o.loop) body.loop = true;
  const fmt = OUTPUT_FORMATS[o.quality === "standard" ? "standard" : "high"];
  await postAudio(`/v1/sound-generation?output_format=${fmt}`, key, { json: body }, out, "sound effects");
}

/* ---------------- Voice changer (speech to speech) ---------------- */

export async function voiceChanger(
  input: { bytes: Buffer; filename: string },
  voiceId: string,
  out: string,
  key: string,
  o: { removeBackgroundNoise?: boolean; settings?: Partial<VoiceSettings>; quality?: "standard" | "high" } = {}
) {
  const form = new FormData();
  form.append("audio", audioBlob(input.bytes, input.filename), input.filename);
  form.append("model_id", "eleven_multilingual_sts_v2");
  const s = cleanVoiceSettings(o.settings);
  form.append("voice_settings", JSON.stringify({ stability: s.stability, similarity_boost: s.similarity_boost, style: s.style, use_speaker_boost: s.use_speaker_boost }));
  if (o.removeBackgroundNoise) form.append("remove_background_noise", "true");
  const fmt = OUTPUT_FORMATS[o.quality === "standard" ? "standard" : "high"];
  await postAudio(`/v1/voice-changer/${encodeURIComponent(voiceId)}?output_format=${fmt}`, key, { form }, out, "voice changer");
}

/* ---------------- Voice isolator ---------------- */

export async function isolateVoice(input: { bytes: Buffer; filename: string }, out: string, key: string) {
  const form = new FormData();
  form.append("audio", audioBlob(input.bytes, input.filename), input.filename);
  await postAudio(`/v1/audio-isolation`, key, { form }, out, "voice isolator");
}

/* ---------------- Speech to text (Scribe) ---------------- */

export interface Transcript {
  text: string;
  languageCode: string;
  languageProbability: number;
  /** Speaker-labelled segments when diarisation is on. */
  segments: { speaker: string; start: number; end: number; text: string }[];
  srt: string;
}

export async function speechToText(
  input: { bytes: Buffer; filename: string },
  key: string,
  o: { languageCode?: string; diarize?: boolean; numSpeakers?: number; tagAudioEvents?: boolean } = {}
): Promise<Transcript> {
  const form = new FormData();
  form.append("file", audioBlob(input.bytes, input.filename), input.filename);
  form.append("model_id", "scribe_v1");
  if (o.languageCode) form.append("language_code", o.languageCode);
  form.append("diarize", o.diarize ? "true" : "false");
  if (o.diarize && o.numSpeakers) form.append("num_speakers", String(Math.min(32, Math.max(1, Math.round(o.numSpeakers)))));
  form.append("tag_audio_events", o.tagAudioEvents === false ? "false" : "true");
  form.append("timestamps_granularity", "word");
  const res = await fetch(`${API}/v1/speech-to-text`, { method: "POST", headers: { "xi-api-key": key }, body: form });
  if (!res.ok) await failure(res, "speech to text");
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const j: any = await res.json();
  const words: any[] = Array.isArray(j?.words) ? j.words : [];
  /* eslint-enable @typescript-eslint/no-explicit-any */
  // Group words into segments: new segment on speaker change, long pause or ~12 words.
  const segments: Transcript["segments"] = [];
  for (const w of words) {
    if (w?.type === "spacing") continue;
    const speaker = String(w?.speaker_id || "");
    const last = segments[segments.length - 1];
    const gap = last ? Number(w.start) - last.end : 0;
    if (!last || last.speaker !== speaker || gap > 1.2 || last.text.split(" ").length >= 12) {
      segments.push({ speaker, start: Number(w.start) || 0, end: Number(w.end) || 0, text: String(w.text || "").trim() });
    } else {
      last.text = `${last.text} ${String(w.text || "").trim()}`.trim();
      last.end = Number(w.end) || last.end;
    }
  }
  const ts = (t: number) => {
    const ms = Math.max(0, Math.round(t * 1000));
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
  };
  const srt = segments
    .map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${o.diarize && s.speaker ? `[${s.speaker}] ` : ""}${s.text}\n`)
    .join("\n");
  return {
    text: String(j?.text || ""),
    languageCode: String(j?.language_code || ""),
    languageProbability: Number(j?.language_probability || 0),
    segments,
    srt,
  };
}

/* ---------------- Voice library ---------------- */

export interface VoiceInfo {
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

let voiceCache: { at: number; key: string; voices: VoiceInfo[] } | null = null;

/** Voices available to this ElevenLabs account (premade + library + cloned). Cached 10 min. */
export async function listVoices(key: string): Promise<VoiceInfo[]> {
  if (voiceCache && voiceCache.key === key && Date.now() - voiceCache.at < 10 * 60 * 1000) return voiceCache.voices;
  const res = await fetch(`${API}/v2/voices?page_size=100&include_total_count=false`, { headers: { "xi-api-key": key } });
  if (!res.ok) await failure(res, "voices");
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const j: any = await res.json();
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const voices: VoiceInfo[] = (j?.voices || []).map((v: any) => ({
    id: String(v.voice_id),
    name: String(v.name || "Voice"),
    category: String(v.category || ""),
    gender: String(v.labels?.gender || ""),
    accent: String(v.labels?.accent || ""),
    age: String(v.labels?.age || ""),
    description: String(v.labels?.description || v.description || "").slice(0, 120),
    useCase: String(v.labels?.use_case || v.labels?.["use case"] || ""),
    previewUrl: String(v.preview_url || ""),
  }));
  voices.sort((a, b) => a.name.localeCompare(b.name));
  voiceCache = { at: Date.now(), key, voices };
  return voices;
}
