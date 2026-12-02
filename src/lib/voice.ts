import fs from "fs";
import { ProviderError } from "./providers";

/** Text-to-speech via ElevenLabs. Writes an MP3 to `out`.
 *  Errors carry the provider's own reason so the user/admin can act on them. */
export async function synthesizeSpeech(text: string, out: string, key: string, voiceId: string, options: { style?: string; quality?: "standard" | "high" } = {}) {
  const voice = voiceId || "21m00Tcm4TlvDq8ikWAM";
  const style = options.style?.trim() || "";
  const enhancedText = style ? `[${style}] ${text}` : text;
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=${options.quality === "standard" ? "mp3_44100_128" : "mp3_44100_192"}`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text: enhancedText, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.35, use_speaker_boost: true } }),
  });
  if (!res.ok) {
    let detail = "";
    try {
      const j = await res.json();
      detail = j?.detail?.message || j?.detail?.status || (typeof j?.detail === "string" ? j.detail : "");
    } catch {
      /* body was not JSON */
    }
    throw new ProviderError(
      `ElevenLabs ${res.status}${detail ? `: ${String(detail).slice(0, 200)}` : ""}`,
      res.status >= 500 || res.status === 429
    );
  }
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
}

/** Rough narration length, used to price a voice request before it runs. */
export function narrationSeconds(text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.ceil(words / 2.5));
}
