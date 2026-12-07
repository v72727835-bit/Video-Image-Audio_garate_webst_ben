import { getKey } from "./keys";
import { JobError } from "./jobs";
import { routeModels, type ModelLean } from "./providers";
import { listVoices, type VoiceInfo } from "./elevenlabs";
import { resolveOwnedVoiceId } from "./voiceClone";

/** Voice categories other users' private voices live in — never offered or accepted
 *  by id (a user's own clone is used through its cloneId instead). */
const PRIVATE_CATEGORIES = new Set(["cloned", "generated"]);

export function publicVoices(voices: VoiceInfo[]) {
  return voices.filter((v) => !PRIVATE_CATEGORIES.has(v.category));
}

export const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"; // Rachel (premade)

/** The ElevenLabs models this user may use for a voice tool, or a clear reason why not. */
export async function voiceModelsFor(plan: string): Promise<ModelLean[]> {
  const models = (await routeModels({ task: "voice", plan, planFallback: true })).filter((m) => m.provider === "elevenlabs");
  if (models.length) return models;
  const hasKey = Boolean(await getKey("ELEVENLABS_API_KEY"));
  if (hasKey) {
    throw new JobError("Voice tools are part of the Starter plan and above. Upgrade to use them.", 403, "model_not_in_plan");
  }
  throw new JobError("Voice tools need an ElevenLabs key. Ask the admin to add it under API Keys.", 503, "no_voice_provider");
}

/**
 * Resolve the voice to speak with: the user's own clone (by cloneId), a public
 * library voice (by ElevenLabs voiceId, checked against the account's list), the
 * admin's default voice, or the built-in default.
 */
export async function resolveVoice(userId: string, key: string, o: { voiceId?: unknown; cloneId?: unknown }): Promise<string> {
  if (typeof o.cloneId === "string" && o.cloneId) {
    const id = await resolveOwnedVoiceId(userId, o.cloneId);
    if (id) return id;
  }
  if (typeof o.voiceId === "string" && /^[A-Za-z0-9]{8,64}$/.test(o.voiceId)) {
    const ok = publicVoices(await listVoices(key)).some((v) => v.id === o.voiceId);
    if (!ok) throw new JobError("That voice isn't available. Pick another voice from the list.", 400, "bad_voice");
    return o.voiceId;
  }
  return (await getKey("ELEVENLABS_VOICE_ID")) || DEFAULT_VOICE_ID;
}
