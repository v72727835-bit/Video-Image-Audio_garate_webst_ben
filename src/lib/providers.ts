import { AsyncLocalStorage } from "async_hooks";
import { connectDB } from "./db";
import { ProviderModel } from "@/models/ProviderModel";
import { getKey } from "./keys";
import { JobError } from "./jobs";

export const PLAN_RANK: Record<string, number> = { free: 0, starter: 1, premium: 2, business: 3 };

export type Task = "image" | "video" | "voice" | "music" | "avatar";

export interface ModelLean {
  key: string;
  provider: string;
  name: string;
  task: Task;
  tier: string;
  unit: "image" | "second";
  creditsPerUnit: number;
  requiresKey: string;
  minPlan: string;
  priority: number;
  qualityScore: number;
}

// Seeded once. Admins can edit rates, plans and the kill switch from the panel;
// edits are never overwritten by a redeploy.
const DEFAULTS = [
  { key: "leonardo-lightning-xl", provider: "leonardo", name: "Leonardo Lightning XL", task: "image", tier: "standard", unit: "image", creditsPerUnit: 6, requiresKey: "LEONARDO_API_KEY", minPlan: "free", priority: 10, qualityScore: 8 },
  { key: "mock-image", provider: "mock", name: "Demo image engine", task: "image", tier: "budget", unit: "image", creditsPerUnit: 6, requiresKey: "", minPlan: "free", priority: 90, qualityScore: 3, notes: "Demo only — placeholder artwork. Used only when no real provider key is configured." },
  { key: "leonardo-motion", provider: "leonardo", name: "Leonardo Motion", task: "video", tier: "premium", unit: "second", creditsPerUnit: 16, requiresKey: "LEONARDO_API_KEY", minPlan: "starter", priority: 10, qualityScore: 9 },
  { key: "mock-video", provider: "mock", name: "Demo video engine", task: "video", tier: "budget", unit: "second", creditsPerUnit: 6, requiresKey: "", minPlan: "free", priority: 90, qualityScore: 3, notes: "Demo only — generated gradient clips. Used only when no real provider key is configured." },
  { key: "elevenlabs-tts", provider: "elevenlabs", name: "ElevenLabs voice", task: "voice", tier: "standard", unit: "second", creditsPerUnit: 1, requiresKey: "ELEVENLABS_API_KEY", minPlan: "starter", priority: 10, qualityScore: 9 },
  { key: "mock-voice", provider: "mock", name: "Subtitles only (no voice)", task: "voice", tier: "budget", unit: "second", creditsPerUnit: 0, requiresKey: "", minPlan: "free", priority: 90, qualityScore: 3, notes: "No voice is generated — captions are burned in instead." },
  { key: "elevenlabs-music", provider: "elevenlabs", name: "ElevenLabs music", task: "music", tier: "standard", unit: "second", creditsPerUnit: 3, requiresKey: "ELEVENLABS_API_KEY", minPlan: "starter", priority: 10, qualityScore: 9, notes: "Text-to-music. The rate is a starting estimate — compare it with your ElevenLabs usage and adjust. Needs a paid ElevenLabs plan and a key allowed to use Music." },
  { key: "elevenlabs-avatar", provider: "elevenlabs", name: "ElevenLabs talking avatar", task: "avatar", tier: "premium", unit: "second", creditsPerUnit: 12, requiresKey: "ELEVENLABS_API_KEY", minPlan: "premium", priority: 10, qualityScore: 9, notes: "Lip-synced talking-avatar video (ElevenLabs Flows). Needs an ElevenLabs Pro plan and a key allowed for video." },
  { key: "mock-avatar", provider: "mock", name: "Demo avatar engine", task: "avatar", tier: "budget", unit: "second", creditsPerUnit: 8, requiresKey: "", minPlan: "free", priority: 90, qualityScore: 3, notes: "Demo only — placeholder talking clip. Used when no real provider key is configured." },
  { key: "mock-music", provider: "mock", name: "Synth music bed", task: "music", tier: "budget", unit: "second", creditsPerUnit: 0.5, requiresKey: "", minPlan: "free", priority: 90, qualityScore: 4, notes: "Generated ambient pad. No external music API is integrated yet." },
] as const;

let seeded = false;
export async function ensureModels() {
  if (seeded) return;
  await connectDB();
  for (const d of DEFAULTS) {
    await ProviderModel.updateOne({ key: d.key }, { $setOnInsert: d }, { upsert: true });
  }
  seeded = true;
}

export async function listModels() {
  await ensureModels();
  return ProviderModel.find().sort({ task: 1, priority: 1 }).lean();
}

export type RoutableModel = ModelLean & { enabled: boolean; disabledUntil?: Date | null };

/** Work started inside demoContext.run({ demo: true }, …) is routed to the demo
 *  engine only — the self-test uses this so it never spends real provider money.
 *  It is scoped to the async call chain, so other users are unaffected. */
export const demoContext = new AsyncLocalStorage<{ demo: boolean }>();

/** Pick the models that may serve this task for this user, best first.
 *  Demo (mock) models are used only when no real provider key is configured. */
export async function routeModels(opts: {
  task: Task;
  plan: string;
  tier?: string;
  /** Music/voice only: a user whose plan does not include the real model gets the
   *  basic built-in one (synth bed / captions) instead of an error. */
  planFallback?: boolean;
}): Promise<ModelLean[]> {
  await ensureModels();
  const all = (await ProviderModel.find({ task: opts.task }).sort({ priority: 1 }).lean()) as unknown as RoutableModel[];
  const keys = new Set<string>();
  if (!demoContext.getStore()?.demo) {
    for (const m of all) {
      if (m.requiresKey && (await getKey(m.requiresKey))) keys.add(m.requiresKey);
    }
  }
  return pickModels(all, { plan: opts.plan, tier: opts.tier, keys, planFallback: opts.planFallback });
}

/** The routing rules, as a pure function (so they can be tested in isolation). */
export function pickModels(
  all: RoutableModel[],
  opts: { plan: string; tier?: string; keys: Set<string>; planFallback?: boolean }
): ModelLean[] {
  const rank = PLAN_RANK[opts.plan] ?? 0;
  const now = Date.now();

  const usable: ModelLean[] = [];
  const mocks: ModelLean[] = [];
  let realConfigured = 0;
  let blockedByPlan = 0;

  for (const m of [...all].sort((a, b) => a.priority - b.priority)) {
    const keyOk = !m.requiresKey || opts.keys.has(m.requiresKey);
    if (m.provider === "mock") {
      if (m.enabled) mocks.push(m);
      continue;
    }
    if (!keyOk) continue;
    realConfigured++;
    if (!m.enabled) continue; // kill switch
    if (m.disabledUntil && new Date(m.disabledUntil).getTime() > now) continue; // circuit breaker
    if ((PLAN_RANK[m.minPlan] ?? 0) > rank) {
      blockedByPlan++;
      continue;
    }
    usable.push(m);
  }

  if (usable.length) {
    return usable.sort(
      (a, b) =>
        Number(b.tier === opts.tier) - Number(a.tier === opts.tier) || a.priority - b.priority
    );
  }
  if (realConfigured > 0) {
    if (blockedByPlan > 0 && opts.planFallback && mocks.length) return mocks;
    if (blockedByPlan > 0) {
      throw new JobError(
        "Your current plan doesn't include the model for this task. Upgrade to continue.",
        403,
        "model_not_in_plan"
      );
    }
    throw new JobError(
      "This model is temporarily unavailable. Please try again shortly.",
      503,
      "no_model"
    );
  }
  if (mocks.length) return mocks; // demo mode — no provider configured
  throw new JobError("No model is available for this task right now.", 503, "no_model");
}

/** Conservative reservation: price the most expensive candidate. */
export function estimateCredits(models: ModelLean[], units: number) {
  return models.reduce((max, m) => Math.max(max, Math.ceil(m.creditsPerUnit * units)), 0);
}

export function creditsFor(model: ModelLean, units: number) {
  return Math.ceil(model.creditsPerUnit * units);
}

/** Price multiplier for a quality tier, applied to the billable units
 *  (images or seconds). Higher tiers use costlier provider models/sizes. */
const IMAGE_Q: Record<string, number> = { draft: 0.67, standard: 1, hd: 1.5, ultra: 3, high: 1.5 };
const VIDEO_Q: Record<string, number> = { "480p": 0.6, "720p": 1, "1080p": 1.6, standard: 0.6, high: 1 };
export function qualityFactor(task: Task, quality?: string, opts: { nativeAudio?: boolean } = {}) {
  if (task === "image") return IMAGE_Q[quality || "standard"] ?? 1;
  if (task === "video") return (VIDEO_Q[quality || "720p"] ?? 1) * (opts.nativeAudio ? 1.25 : 1);
  return 1;
}

/** Credits to actually bill once a job finishes. Demo/mock output (no provider
 *  key, or the mock fallback model) is free — the reservation is fully released. */
export function billableCredits(model: ModelLean, units: number, mock?: boolean) {
  if (mock || model.provider === "mock") return 0;
  return creditsFor(model, units);
}

/* ---------------- failure handling ---------------- */

export class TimeoutError extends Error {
  constructor(message = "The provider took too long to respond.") {
    super(message);
  }
}
export class ProviderError extends Error {
  transient: boolean;
  constructor(message: string, transient = false) {
    super(message);
    this.transient = transient;
  }
}

export function isTransient(e: unknown) {
  if (e instanceof ProviderError) return e.transient;
  const msg = String((e as Error)?.message || "");
  return /\b(429|500|502|503|504)\b|ECONN|ETIMEDOUT|EAI_AGAIN|fetch failed|socket hang up|rate limit/i.test(msg);
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError()), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function recordOutcome(
  key: string,
  o: { ok: boolean; latencyMs: number; error?: string }
) {
  await connectDB();
  if (o.ok) {
    await ProviderModel.updateOne(
      { key },
      { $inc: { calls: 1, totalLatencyMs: o.latencyMs }, $set: { consecutiveFailures: 0 } }
    );
    return;
  }
  const doc = await ProviderModel.findOneAndUpdate(
    { key },
    {
      $inc: { calls: 1, failures: 1, consecutiveFailures: 1, totalLatencyMs: o.latencyMs },
      $set: { lastError: (o.error || "").slice(0, 300), lastErrorAt: new Date() },
    },
    { new: true }
  );
  // circuit breaker: 5 failures in a row pause the model for 5 minutes
  if (doc && doc.consecutiveFailures >= 5) {
    await ProviderModel.updateOne(
      { key },
      { $set: { disabledUntil: new Date(Date.now() + 5 * 60 * 1000), consecutiveFailures: 0 } }
    );
  }
}

export interface RoutedResult<T> {
  result: T;
  model: ModelLean;
  attempts: number;
  latencyMs: number;
  fallbackFrom?: string;
}

/** Run `run` against the candidate models with bounded retries and fail-over.
 *  A timeout is never retried or failed over: the provider may still be doing
 *  (and billing us for) the work, so a blind retry would pay twice. */
export async function runRouted<T>(opts: {
  models: ModelLean[];
  maxAttempts: number;
  timeoutMs: number;
  run: (m: ModelLean) => Promise<T>;
  beat?: () => Promise<void>;
}): Promise<RoutedResult<T>> {
  let attempts = 0;
  let lastErr: unknown;
  for (const m of opts.models) {
    let tries = 0;
    while (attempts < opts.maxAttempts) {
      attempts++;
      tries++;
      if (opts.beat) await opts.beat();
      const t0 = Date.now();
      try {
        const result = await withTimeout(opts.run(m), opts.timeoutMs);
        const latencyMs = Date.now() - t0;
        await recordOutcome(m.key, { ok: true, latencyMs });
        return {
          result,
          model: m,
          attempts,
          latencyMs,
          fallbackFrom: opts.models[0].key !== m.key ? opts.models[0].key : undefined,
        };
      } catch (e) {
        lastErr = e;
        await recordOutcome(m.key, {
          ok: false,
          latencyMs: Date.now() - t0,
          error: (e as Error)?.message,
        });
        if (e instanceof TimeoutError) throw withAttempts(e, attempts);
        if (isTransient(e) && attempts < opts.maxAttempts) {
          await sleep(Math.min(4000, 500 * 2 ** (tries - 1)));
          continue;
        }
        break; // not retryable — fail over to the next model
      }
    }
    if (attempts >= opts.maxAttempts) break;
  }
  throw withAttempts(lastErr instanceof Error ? lastErr : new Error("All providers failed"), attempts);
}

/** Tag an error with how many provider attempts were made, for the job record. */
function withAttempts<E extends Error>(e: E, attempts: number): E {
  (e as E & { attempts?: number }).attempts = attempts;
  return e;
}

export function attemptsOf(e: unknown): number | undefined {
  return (e as { attempts?: number } | undefined)?.attempts;
}
