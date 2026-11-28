import { connectDB } from "./db";
import { AppConfig } from "@/models/AppConfig";

// Platform controls an admin can change at runtime (no deploy needed).
export const SETTING_DEFS = {
  MAX_CONCURRENT_JOBS: {
    label: "Max concurrent jobs per user",
    desc: "A user can't start new work while this many jobs are already running.",
    default: 3,
  },
  DAILY_CREDIT_CAP: {
    label: "Daily credit spend cap per user",
    desc: "Hard stop: new jobs are blocked once a user's spend today would exceed this.",
    default: 5000,
  },
  APPROVAL_THRESHOLD: {
    label: "Approval threshold (credits)",
    desc: "A render costing more than this needs explicit confirmation before it starts.",
    default: 600,
  },
  MAX_RETRIES: {
    label: "Max retries per job",
    desc: "Bounded retries for transient provider errors. Timeouts are never retried blindly.",
    default: 2,
  },
  JOB_TIMEOUT_SEC: {
    label: "Job timeout (seconds)",
    desc: "A running job with no heartbeat for this long is failed and refunded.",
    default: 600,
  },
  INR_PER_CREDIT: {
    label: "Provider cost per credit (INR)",
    desc: "Used to estimate our real cost per job for margin reporting.",
    default: 0.12,
  },
  GST_PCT: {
    label: "GST on subscriptions (%)",
    desc: "Treated as included in the plan price. Used for the financial overview only — confirm with your accountant.",
    default: 18,
  },
  GATEWAY_FEE_PCT: {
    label: "Payment gateway fee (%)",
    desc: "Estimated Razorpay fee, used for the financial overview.",
    default: 2,
  },
  MONTHLY_OPEX_INR: {
    label: "Monthly operating cost (INR)",
    desc: "Hosting, support and other fixed costs, used for the contribution estimate.",
    default: 0,
  },
  SIGNUPS_ENABLED: {
    label: "Allow new sign-ups (1 = yes, 0 = no)",
    desc: "Turn off to stop new accounts from registering.",
    default: 1,
  },
  GENERATION_ENABLED: {
    label: "Generation enabled (1 = yes, 0 = no)",
    desc: "Master switch: set to 0 to stop every new generation.",
    default: 1,
  },
} as const;

export type SettingKey = keyof typeof SETTING_DEFS;

const cache = new Map<string, { v: number; t: number }>();
const TTL = 15_000;

export async function getSetting(key: SettingKey): Promise<number> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  let v: number = SETTING_DEFS[key].default;
  try {
    await connectDB();
    const doc = await AppConfig.findOne({ key: `SETTING_${key}` });
    if (doc && doc.value !== "" && !Number.isNaN(Number(doc.value))) v = Number(doc.value);
  } catch {
    // fall back to the default
  }
  cache.set(key, { v, t: Date.now() });
  return v;
}

export async function getAllSettings() {
  const out: Record<string, number> = {};
  for (const k of Object.keys(SETTING_DEFS) as SettingKey[]) out[k] = await getSetting(k);
  return out;
}

export async function setSetting(key: SettingKey, value: number) {
  await connectDB();
  await AppConfig.findOneAndUpdate(
    { key: `SETTING_${key}` },
    { key: `SETTING_${key}`, value: String(value), label: SETTING_DEFS[key].label },
    { upsert: true, new: true }
  );
  cache.delete(key);
}
