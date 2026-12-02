import { ProviderError } from "./providers";

const FLOWS = "https://api.elevenlabs.io/v1/flows/video";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface TalkingVideoResult {
  contentUrl: string;
  mime: string;
}

/**
 * Create a lip-synced talking-avatar video via the ElevenLabs Flows API
 * (creatify-aurora-2): an avatar image + a voice audio clip -> an MP4.
 * The image and audio are sent inline as base64. Polls until done.
 */
export async function composeTalkingVideo(
  apiKey: string,
  opts: {
    image: { bytes: Buffer; mime: string };
    audio: { bytes: Buffer; mime: string };
    resolution?: "480p" | "720p" | "1080p";
  }
): Promise<TalkingVideoResult> {
  const body = {
    model_id: "creatify-aurora-2",
    image: {
      type: "inline_base64",
      content_base64: opts.image.bytes.toString("base64"),
      mime_type: opts.image.mime,
    },
    audio: {
      type: "inline_base64",
      content_base64: opts.audio.bytes.toString("base64"),
      mime_type: opts.audio.mime,
    },
    resolution: opts.resolution || "720p",
  };

  const res = await fetch(FLOWS, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data?.detail?.message || data?.detail || "") as string;
    throw new ProviderError(
      `ElevenLabs avatar ${res.status}${detail ? `: ${String(detail).slice(0, 220)}` : ""}`,
      res.status >= 500 || res.status === 429
    );
  }
  const id: string = data?.id;
  if (!id) throw new ProviderError("ElevenLabs did not return a job id.");

  // Poll for completion (video can take a while).
  for (let i = 0; i < 90; i++) {
    await sleep(4000);
    const r = await fetch(`${FLOWS}/${id}`, { headers: { "xi-api-key": apiKey } });
    if (r.status === 429) continue;
    const d = await r.json().catch(() => ({}));
    const status: string = d?.status;
    if (status === "completed") {
      const url: string = d?.content_url;
      if (!url) throw new ProviderError("Avatar completed but returned no video.");
      return { contentUrl: url, mime: d?.content_mime_type || "video/mp4" };
    }
    if (status === "failed") {
      throw new ProviderError(
        `Avatar generation failed${d?.failure_reason ? `: ${d.failure_reason}` : ""}`,
        d?.failure_reason === "model_error" || d?.failure_reason === "internal_error"
      );
    }
  }
  throw new ProviderError("Avatar generation timed out.");
}
