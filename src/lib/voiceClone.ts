import { connectDB } from "./db";
import { VoiceClone, type VoiceCloneDoc, CONSENT_TEXT } from "@/models/VoiceClone";
import { getKey } from "./keys";
import { JobError } from "./jobs";
import { ProviderError } from "./providers";
import { logActivity } from "./activity";

export interface ConsentInput {
  agreed: boolean;
  byName: string;
  ip?: string;
}

/** Create an instant voice clone on ElevenLabs from uploaded samples, gated by
 *  an explicit recorded consent. Returns the stored VoiceClone. */
export async function createVoiceClone(
  userId: string,
  opts: { name: string; files: { bytes: Buffer; filename: string }[]; consent: ConsentInput }
): Promise<VoiceCloneDoc> {
  const name = opts.name.trim().slice(0, 80);
  if (name.length < 2) throw new JobError("Give the voice a name.", 400, "bad_name");
  if (!opts.consent.agreed || opts.consent.byName.trim().length < 2) {
    throw new JobError("Consent is required: tick the box and type the authorizing person's name.", 400, "consent_required");
  }
  if (!opts.files.length) throw new JobError("Upload at least one voice sample.", 400, "no_samples");

  const key = await getKey("ELEVENLABS_API_KEY");
  if (!key) {
    throw new JobError("Voice cloning needs an ElevenLabs API key. Ask the admin to add it under API Keys.", 503, "no_provider");
  }

  const form = new FormData();
  form.append("name", name);
  form.append("remove_background_noise", "true");
  form.append("labels", JSON.stringify({ use_case: "aioxo-clone" }));
  for (const f of opts.files) {
    form.append("files", new Blob([new Uint8Array(f.bytes)], { type: "audio/mpeg" }), f.filename);
  }

  const res = await fetch("https://api.elevenlabs.io/v1/voices/add", {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data?.detail?.message || data?.detail || "") as string;
    throw new ProviderError(`ElevenLabs clone ${res.status}${detail ? `: ${String(detail).slice(0, 200)}` : ""}`, res.status >= 500);
  }
  const voiceId: string = data?.voice_id;
  if (!voiceId) throw new ProviderError("ElevenLabs did not return a voice id.");

  await connectDB();
  const clone = await VoiceClone.create({
    user: userId,
    name,
    providerVoiceId: voiceId,
    status: "active",
    sampleCount: opts.files.length,
    consent: {
      agreed: true,
      byName: opts.consent.byName.trim().slice(0, 120),
      text: CONSENT_TEXT,
      at: new Date(),
      ip: opts.consent.ip || "",
    },
  });
  await logActivity(userId, "clone.create", voiceId, { changes: [`voice clone "${name}" · consent by ${clone.consent.byName}`] });
  return clone;
}

export async function listVoiceClones(userId: string) {
  await connectDB();
  return VoiceClone.find({ user: userId }).sort({ createdAt: -1 });
}

export async function getOwnedClone(userId: string, id: string): Promise<VoiceCloneDoc> {
  await connectDB();
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new JobError("Not found", 404, "not_found");
  const c = await VoiceClone.findOne({ _id: id, user: userId });
  if (!c) throw new JobError("Not found", 404, "not_found");
  return c;
}

/** Revoke a clone: delete it at ElevenLabs and mark it revoked (audited). */
export async function revokeVoiceClone(userId: string, id: string) {
  const clone = await getOwnedClone(userId, id);
  if (clone.status === "revoked") return clone;
  const key = await getKey("ELEVENLABS_API_KEY");
  if (key && clone.providerVoiceId) {
    try {
      await fetch(`https://api.elevenlabs.io/v1/voices/${clone.providerVoiceId}`, {
        method: "DELETE",
        headers: { "xi-api-key": key },
      });
    } catch {
      /* even if the remote delete fails, we still mark it revoked locally */
    }
  }
  await VoiceClone.updateOne({ _id: clone._id }, { $set: { status: "revoked", revokedAt: new Date() } });
  await logActivity(userId, "clone.revoke", clone.providerVoiceId, { changes: [`revoked voice clone "${clone.name}"`] });
  return getOwnedClone(userId, id);
}

/** Resolve a usable ElevenLabs voice id the caller is allowed to use (an active
 *  clone of theirs), or empty if the id is not theirs. */
export async function resolveOwnedVoiceId(userId: string, cloneId?: string): Promise<string> {
  if (!cloneId) return "";
  await connectDB();
  if (!/^[a-f0-9]{24}$/i.test(cloneId)) return "";
  const c = await VoiceClone.findOne({ _id: cloneId, user: userId, status: "active" }).select("providerVoiceId");
  return c?.providerVoiceId || "";
}

export function serializeClone(c: VoiceCloneDoc) {
  const x = c as VoiceCloneDoc & { createdAt?: Date };
  return {
    id: String(c._id),
    name: c.name,
    status: c.status,
    sampleCount: c.sampleCount,
    consentBy: c.consent?.byName || "",
    createdAt: x.createdAt?.toISOString(),
    revokedAt: c.revokedAt ? new Date(c.revokedAt).toISOString() : null,
  };
}
