import { connectDB } from "./db";
import { AppConfig } from "@/models/AppConfig";
import { decryptSecret } from "./secrets";

// Provider keys can be set from the admin panel (stored encrypted in the DB)
// or from the server environment. The panel value wins.
export const MANAGED_KEYS = [
  { key: "LEONARDO_API_KEY", label: "Leonardo.ai", hint: "Enables real image & video generation" },
  { key: "ELEVENLABS_API_KEY", label: "ElevenLabs", hint: "Enables real voice narration (text-to-speech)" },
  { key: "RAZORPAY_KEY_ID", label: "Razorpay Key ID", hint: "Public key id for checkout (rzp_live_… / rzp_test_…)" },
  { key: "RAZORPAY_KEY_SECRET", label: "Razorpay Key Secret", hint: "Secret used to create orders and verify payments" },
] as const;

export async function getKey(name: string): Promise<string> {
  try {
    await connectDB();
    const c = await AppConfig.findOne({ key: name });
    const v = c?.value ? decryptSecret(c.value) : "";
    if (v) return v;
  } catch {
    // fall back to env
  }
  return process.env[name] || "";
}
