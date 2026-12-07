import fs from "fs";
import { ProviderError, type ModelLean } from "./providers";
import { makeMusic } from "./media";
import { getKey } from "./keys";

/** Text-to-music via ElevenLabs (POST /v1/music). Writes the returned audio to `out`.
 *  Length must be 3s–600s. The provider's own error reason is passed through. */
export interface MusicOptions {
  /** Guarantee no vocals. */
  instrumental?: boolean;
  quality?: "standard" | "high";
  seed?: number;
}

export async function composeElevenLabsMusic(prompt: string, seconds: number, out: string, key: string, o: MusicOptions = {}) {
  const body: Record<string, unknown> = {
    prompt: prompt.slice(0, 4000),
    music_length_ms: Math.round(Math.min(600, Math.max(3, seconds)) * 1000),
    // The API default is the deprecated music_v1; pin the current model.
    model_id: process.env.ELEVENLABS_MUSIC_MODEL || "music_v2_5",
  };
  if (o.instrumental) body.force_instrumental = true;
  if (Number.isInteger(o.seed)) body.seed = o.seed;
  const fmt = o.quality === "standard" ? "mp3_44100_128" : "mp3_44100_192";

  const res = await fetch(`https://api.elevenlabs.io/v1/music?output_format=${fmt}`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = "";
    try {
      const j = await res.json();
      const d = j?.detail;
      detail = (typeof d === "string" ? d : d?.message || d?.status || "") as string;
      const hint = d?.data?.prompt_suggestion;
      if (hint) detail += ` Try: "${String(hint).slice(0, 160)}"`;
    } catch {
      /* body was not JSON */
    }
    throw new ProviderError(
      `ElevenLabs music ${res.status}${detail ? `: ${detail.slice(0, 260)}` : ""}`,
      res.status >= 500 || res.status === 429
    );
  }
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
}

/** Make music with whichever model the router picked. */
export async function generateMusic(
  model: ModelLean,
  out: string,
  o: { prompt: string; seconds: number; mood: string } & MusicOptions
) {
  if (model.provider === "elevenlabs") {
    const key = await getKey("ELEVENLABS_API_KEY");
    await composeElevenLabsMusic(o.prompt, o.seconds, out, key, o);
  } else {
    await makeMusic(out, { duration: o.seconds, mood: o.mood });
  }
}
