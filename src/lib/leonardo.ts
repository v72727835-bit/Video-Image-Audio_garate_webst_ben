/**
 * Leonardo.Ai API client (v2 generations API).
 *
 * Real image + video generation when an API key is provided (admin panel / env),
 * with a clearly-labelled MOCK mode when it is not, so the studio stays demo-able
 * before credentials are wired.
 *
 * Contracts follow the v2 docs (https://docs.leonardo.ai):
 *   - Create:  POST https://cloud.leonardo.ai/api/rest/v2/generations
 *              body { model, public, parameters }  ->  { generationId, apiCreditCost }
 *   - Poll:    GET  https://cloud.leonardo.ai/api/rest/v1/generations/{id}
 *              -> { generations_by_pk: { status, generated_images[] } }
 *   - Sync:    POST https://cloud.leonardo.ai/api/rest/v2/generationssync (remove-bg)
 *   - Upload:  POST /api/rest/v1/init-image  then multipart POST to the presigned url
 *
 * Model strings are configurable via env so the admin can move to a newer model
 * without a code change:
 *   LEONARDO_IMAGE_MODEL   (default "lightning-xl")
 *   LEONARDO_EDIT_MODEL    (default "flux-kontext-pro")  — product / image reference
 *   LEONARDO_VIDEO_MODEL   (default "motion_2.0")
 */

const API_V2 = "https://cloud.leonardo.ai/api/rest/v2";
const API_V1 = "https://cloud.leonardo.ai/api/rest/v1";

const IMAGE_MODEL = () => process.env.LEONARDO_IMAGE_MODEL || "lightning-xl";
const EDIT_MODEL = () => process.env.LEONARDO_EDIT_MODEL || process.env.LEONARDO_IMAGE_MODEL || "lightning-xl";
const VIDEO_MODEL = () => process.env.LEONARDO_VIDEO_MODEL || "motion_2.0";

function authHeaders(apiKey: string) {
  return {
    accept: "application/json",
    "content-type": "application/json",
    authorization: `Bearer ${apiKey}`,
  };
}

/** Pull a human-readable message out of Leonardo's several error shapes. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
function leoError(data: any, fallback: string): string {
  // Array of validation errors: [{ message, errors:[{message}] }]
  const node = Array.isArray(data) ? data[0] : data;
  if (!node) return fallback;
  if (typeof node === "string") return node;
  if (node.error) return node.error;
  const inner = node.errors;
  if (Array.isArray(inner) && inner.length) {
    const msg = inner.map((e: any) => e?.message || e?.extensions?.message).filter(Boolean).join("; ");
    if (msg) return msg;
  }
  if (node.message) return node.message;
  return fallback;
}

export interface ImageReference {
  id: string;
  type?: "UPLOADED" | "GENERATED";
  strength?: "LOW" | "MID" | "HIGH";
}

export interface GenImageOptions {
  prompt: string;
  apiKey?: string;
  width?: number;
  height?: number;
  numImages?: number;
  modelId?: string;
  /** Product / style reference images (image-to-image). Switches to the edit model. */
  references?: ImageReference[];
  quality?: "standard" | "high";
}

export interface GenVideoOptions {
  prompt: string;
  apiKey?: string;
  duration?: number; // seconds
  aspectRatio?: string;
  /** Uploaded image id to animate (image-to-video start frame). */
  startFrameId?: string;
  withAudio?: boolean;
  modelId?: string;
}

export interface GenResult {
  outputs: string[];
  thumbnail: string;
  providerJobId: string;
  creditsUsed: number;
  mock: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------- MOCK helpers (no API key) ---------------- */

function hashSeed(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function gradientDataUri(seed: string, w = 768, h = 768): string {
  const n = hashSeed(seed);
  const hue1 = n % 360;
  const hue2 = (hue1 + 40 + (n % 60)) % 360;
  const hue3 = (hue1 + 200) % 360;
  const cx = 20 + (n % 60);
  const cy = 15 + ((n >> 3) % 60);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>
<defs>
<linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
<stop offset='0' stop-color='hsl(${hue1},70%,22%)'/>
<stop offset='0.55' stop-color='hsl(${hue2},65%,30%)'/>
<stop offset='1' stop-color='hsl(${hue3},60%,14%)'/>
</linearGradient>
<radialGradient id='r' cx='${cx}%' cy='${cy}%' r='70%'>
<stop offset='0' stop-color='hsl(${hue2},90%,65%)' stop-opacity='0.55'/>
<stop offset='1' stop-color='hsl(${hue2},90%,65%)' stop-opacity='0'/>
</radialGradient>
</defs>
<rect width='${w}' height='${h}' fill='url(#g)'/>
<rect width='${w}' height='${h}' fill='url(#r)'/>
<circle cx='${n % w}' cy='${(n >> 5) % h}' r='${60 + (n % 120)}' fill='hsl(${hue3},80%,60%)' opacity='0.18'/>
<circle cx='${(n >> 7) % w}' cy='${(n >> 2) % h}' r='${40 + (n % 90)}' fill='hsl(${hue1},80%,70%)' opacity='0.14'/>
</svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

function mockImages(seed: string, n: number, w = 768, h = 768): string[] {
  return Array.from({ length: n }).map((_, i) => gradientDataUri(seed + i, w, h));
}

const SAMPLE_VIDEO =
  "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";

/** Demo-mode fault injection so failure handling can be demonstrated and tested
 *  end to end. Only reachable when no real provider key is configured. */
export function mockFault(prompt: string) {
  if (/__fail503__/.test(prompt)) throw new Error("503 Service Unavailable (simulated provider outage)");
  if (/__failhard__/.test(prompt)) throw new Error("Request rejected by the provider (simulated)");
}

/* ---------------- dimensions ---------------- */

const clamp8 = (v: number, lo = 32, hi = 2048) =>
  Math.max(lo, Math.min(hi, Math.round(v / 8) * 8));

/** Motion 2.0 only accepts a fixed set of width×height pairs. */
function motionSize(aspectRatio?: string): { width: number; height: number } | null {
  switch (aspectRatio) {
    case "9:16":
      return { width: 720, height: 1280 };
    case "16:9":
      return { width: 1280, height: 720 };
    case "4:5":
    case "3:4":
      return { width: 576, height: 720 };
    default:
      return null; // 1:1 and others -> let the model use the start frame / default
  }
}

/* ---------------- shared create + poll ---------------- */

interface CreateResult {
  generationId: string;
  apiCreditCost: number | null;
}

/** Pull a generation id out of whichever shape the API returns. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
function extractGenerationId(data: any): string | undefined {
  const node = Array.isArray(data) ? data[0] : data;
  return (
    node?.generationId ||
    node?.id ||
    node?.generate?.generationId ||          // v2 envelope: { generate: { generationId } }
    node?.generate?.id ||
    node?.sdGenerationJob?.generationId ||
    node?.motionVideoGenerationJob?.generationId ||
    node?.motionSvdGenerationJob?.generationId ||
    node?.generations_by_pk?.id ||
    node?.job?.id ||
    node?.data?.generationId ||
    node?.data?.generate?.generationId
  );
}

async function createGeneration(
  apiKey: string,
  model: string,
  parameters: Record<string, unknown>
): Promise<CreateResult> {
  const res = await fetch(`${API_V2}/generations`, {
    method: "POST",
    headers: authHeaders(apiKey),
    body: JSON.stringify({ model, public: false, parameters }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(leoError(data, `Leonardo ${res.status} (${model}): request failed`));
  const generationId = extractGenerationId(data);
  if (!generationId) {
    // Surface what the API actually returned so the exact shape is visible.
    const keys = data && typeof data === "object" ? Object.keys(data).join(", ") : typeof data;
    const snippet = JSON.stringify(data).slice(0, 220);
    throw new Error(`Leonardo (${model}) returned no generation id. Response keys: [${keys}]. ${snippet}`);
  }
  return { generationId, apiCreditCost: data?.apiCreditCost ?? null };
}

type Img = {
  url?: string;
  motionMP4URL?: string;
  motion_mp4_url?: string;
  videoURL?: string;
  video_url?: string;
};

function urlsFrom(images: Img[], video: boolean): string[] {
  return (images || [])
    .map((img) =>
      video
        ? img.motionMP4URL || img.motion_mp4_url || img.videoURL || img.video_url || img.url
        : img.url
    )
    .filter((u): u is string => Boolean(u));
}

async function pollGeneration(
  apiKey: string,
  jobId: string,
  opts: { video: boolean; tries?: number; intervalMs?: number }
): Promise<string[]> {
  const { video, tries = video ? 60 : 30, intervalMs = video ? 4000 : 2500 } = opts;
  const headers = authHeaders(apiKey);
  /* eslint-disable @typescript-eslint/no-explicit-any */
  for (let i = 0; i < tries; i++) {
    await sleep(intervalMs);
    // Try the v1 get-by-id first, then the v2 path, tolerating either shape.
    let data: any = {};
    for (const url of [`${API_V1}/generations/${jobId}`, `${API_V2}/generations/${jobId}`]) {
      const res = await fetch(url, { headers });
      if (res.status === 429) { data = {}; break; }
      if (res.status === 404) continue; // wrong version — try the other
      data = await res.json().catch(() => ({}));
      break;
    }
    const gen = data?.generations_by_pk || data?.generation || data?.generate || data;
    const status: string | undefined = (gen?.status || "").toString().toUpperCase();
    const images = gen?.generated_images || gen?.images || gen?.results;
    if (status === "COMPLETE" || status === "COMPLETED" || status === "FINISHED") {
      const out = urlsFrom(images || [], video);
      if (out.length) return out;
      throw new Error("Leonardo completed but returned no output");
    }
    if (status === "FAILED" || status === "ERROR") throw new Error("Generation failed on Leonardo");
    // Some responses return images without an explicit status — accept them.
    if (images && images.length) {
      const out = urlsFrom(images, video);
      if (out.length) return out;
    }
  }
  throw new Error("Generation timed out");
  /* eslint-enable @typescript-eslint/no-explicit-any */
}

/* ---------------- Image generation ---------------- */

export async function generateImage(opts: GenImageOptions): Promise<GenResult> {
  const { prompt, width = 1024, height = 1024, numImages = 1, apiKey = "", references } = opts;
  const scale = opts.quality === "standard" ? 0.75 : 1;
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);

  if (!apiKey) {
    mockFault(prompt);
    await sleep(1400);
    const outputs = mockImages(prompt + Date.now(), numImages, w, h);
    return {
      outputs,
      thumbnail: outputs[0],
      providerJobId: "mock-" + Date.now(),
      creditsUsed: numImages * 6,
      mock: true,
    };
  }

  const hasRef = references && references.length > 0;
  const baseParams: Record<string, unknown> = {
    prompt,
    width: clamp8(w),
    height: clamp8(h),
    quantity: Math.max(1, Math.min(8, numImages)),
  };
  if (hasRef) {
    baseParams.guidances = {
      image_reference: references!.slice(0, 4).map((r) => ({
        image: { id: r.id, type: r.type || "UPLOADED" },
        strength: r.strength || "MID",
      })),
    };
  }

  // Some models require a `mode` (FAST | QUALITY | ULTRA); others reject it.
  const modeVal = opts.quality === "standard" ? "FAST" : "QUALITY";
  const needsMode = (m: string) => /lightning|phoenix|lucid|kino|anime|album|vision|diffusion/i.test(m);
  const paramsFor = (m: string) => (needsMode(m) ? { ...baseParams, mode: modeVal } : { ...baseParams });

  // Try the configured model first, then widely-available fallbacks — so a model
  // that isn't enabled on this account doesn't block us.
  const candidates = Array.from(
    new Set([
      opts.modelId,
      hasRef ? EDIT_MODEL() : IMAGE_MODEL(),
      IMAGE_MODEL(),
      "lightning-xl",
      "phoenix-v1.0",
      "flux-dev",
    ].filter(Boolean) as string[])
  );

  let generationId = "";
  let apiCreditCost: number | null = null;
  let lastErr: unknown;
  for (const m of candidates) {
    try {
      const r = await createGeneration(apiKey, m, paramsFor(m));
      generationId = r.generationId;
      apiCreditCost = r.apiCreditCost;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!generationId) throw lastErr instanceof Error ? lastErr : new Error("Leonardo image request failed");
  const outputs = await pollGeneration(apiKey, generationId, { video: false });
  return {
    outputs,
    thumbnail: outputs[0] || "",
    providerJobId: generationId,
    creditsUsed: apiCreditCost ?? numImages * 6,
    mock: false,
  };
}

/* ---------------- Video generation (Motion / text & image to video) ---------------- */

export async function generateVideo(opts: GenVideoOptions): Promise<GenResult> {
  const { prompt, duration = 5, apiKey = "", aspectRatio, startFrameId } = opts;

  if (!apiKey) {
    mockFault(prompt);
    await sleep(2200);
    return {
      outputs: [SAMPLE_VIDEO],
      thumbnail: gradientDataUri(prompt + "vid", 1280, 720),
      providerJobId: "mock-vid-" + Date.now(),
      creditsUsed: Math.max(1, Math.round(duration)) * 16,
      mock: true,
    };
  }

  const model = opts.modelId || VIDEO_MODEL();
  const isVeo = /^veo/i.test(model);
  const parameters: Record<string, unknown> = { prompt, quantity: 1 };

  if (isVeo) {
    parameters.duration = [4, 6, 8].includes(Math.round(duration)) ? Math.round(duration) : 8;
    parameters.motion_has_audio = opts.withAudio ?? true;
    const s = motionSize(aspectRatio) || { width: 1280, height: 720 };
    parameters.width = s.width;
    parameters.height = s.height;
  } else {
    // motion_2.0 family
    parameters.prompt_enhance = "AUTO";
    parameters.frame_interpolation = true;
    const s = motionSize(aspectRatio);
    if (s) {
      parameters.width = s.width;
      parameters.height = s.height;
    }
  }

  if (startFrameId) {
    parameters.guidances = {
      start_frame: [{ image: { id: startFrameId, type: "UPLOADED" } }],
    };
  }

  const { generationId, apiCreditCost } = await createGeneration(apiKey, model, parameters);
  const outputs = await pollGeneration(apiKey, generationId, { video: true });
  return {
    outputs,
    thumbnail: "",
    providerJobId: generationId,
    creditsUsed: apiCreditCost ?? Math.max(1, Math.round(duration)) * 16,
    mock: false,
  };
}

/* ---------------- Init-image upload (presigned) ---------------- */

/** Upload bytes to Leonardo and return the init-image id for use as a reference. */
export async function uploadInitImage(
  apiKey: string,
  bytes: Buffer,
  ext: "png" | "jpg" | "jpeg" | "webp"
): Promise<string> {
  const initRes = await fetch(`${API_V1}/init-image`, {
    method: "POST",
    headers: authHeaders(apiKey),
    body: JSON.stringify({ extension: ext }),
  });
  const init = await initRes.json().catch(() => ({}));
  if (!initRes.ok) throw new Error(leoError(init, "Leonardo upload init failed"));
  const up = init?.uploadInitImage;
  if (!up?.url || !up?.fields || !up?.id) throw new Error("Leonardo upload init response malformed");

  const fields: Record<string, string> = JSON.parse(up.fields);
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const mime =
    ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  // File must be appended last.
  form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), `upload.${ext}`);

  const putRes = await fetch(up.url, { method: "POST", body: form });
  if (putRes.status !== 204 && !putRes.ok) {
    throw new Error(`Leonardo storage upload failed (${putRes.status})`);
  }
  return up.id as string;
}

/* ---------------- Background removal (product photoshoot) ---------------- */

export interface RemoveBgResult {
  url: string;
  cost: number;
  mock: boolean;
}

/** Cut the product out of its background, optionally compositing onto another
 *  uploaded background image or a solid colour. Synchronous (one request). */
export async function removeBackground(
  apiKey: string,
  imageId: string,
  opts: { backgroundId?: string; bgColor?: string; format?: "png" | "jpg" | "webp" } = {}
): Promise<RemoveBgResult> {
  if (!apiKey) {
    await sleep(800);
    return { url: gradientDataUri("removebg" + imageId, 1024, 1024), cost: 0, mock: true };
  }
  const parameters: Record<string, unknown> = {
    format: opts.format || "png",
    size: "auto",
    type: "auto",
    guidances: {
      image_reference: [{ image: { id: imageId, type: "UPLOADED" } }],
      ...(opts.backgroundId
        ? { background_image_reference: [{ image: { id: opts.backgroundId, type: "UPLOADED" } }] }
        : {}),
    },
  };
  if (opts.bgColor) parameters.bg_color = opts.bgColor;

  const res = await fetch(`${API_V2}/generationssync`, {
    method: "POST",
    headers: authHeaders(apiKey),
    body: JSON.stringify({ model: "remove-bg", public: false, ephemeral: true, parameters }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(leoError(data, `Leonardo remove-bg ${res.status} failed`));

  // The sync call may return the image directly, as base64, or (when the job
  // needs a moment) only an id to retrieve. Handle all three.
  const first = data?.results?.[0];
  let url: string | undefined =
    first?.url || first?.dataB64 ? (first.url || `data:image/png;base64,${first.dataB64}`) : undefined;
  url = url || data?.generated_images?.[0]?.url;

  if (!url && Number(data?.blockedCount) > 0) {
    throw new Error("Leonardo's content filter blocked this image. Try a different product photo.");
  }

  // Fallback: retrieve the generation by id (sync sometimes returns only the id).
  const genId: string | undefined = data?.id || data?.generationId || data?.sdGenerationJob?.generationId;
  if (!url && genId) {
    const outs = await pollGeneration(apiKey, genId, { video: false, tries: 12, intervalMs: 2500 }).catch(() => []);
    url = outs[0];
  }

  if (!url) {
    throw new Error(
      `Leonardo remove-bg returned no image${genId ? ` (job ${String(genId).slice(0, 8)})` : ""}. The photo may be too small or unsupported — try a larger JPG/PNG.`
    );
  }
  const amt = Number(data?.cost?.amount);
  return { url, cost: Number.isFinite(amt) ? amt : 0, mock: false };
}
