import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

/** A cloned voice tied to an explicit, recorded consent (v2.1 §8: authorized
 *  face/voice cloning with consent, rights metadata and revocation handling). */
const voiceCloneSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true },
    provider: { type: String, default: "elevenlabs" },
    providerVoiceId: { type: String, default: "" }, // ElevenLabs voice_id
    status: { type: String, enum: ["active", "revoked"], default: "active", index: true },
    sampleCount: { type: Number, default: 0 },

    consent: {
      agreed: { type: Boolean, default: false },
      byName: { type: String, default: "" }, // the person who authorized the clone
      text: { type: String, default: "" }, // the exact consent statement shown
      at: { type: Date },
      ip: { type: String, default: "" },
    },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export type VoiceCloneDoc = InferSchemaType<typeof voiceCloneSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const VoiceClone = models.VoiceClone || model("VoiceClone", voiceCloneSchema);

export const CONSENT_TEXT =
  "I confirm I am the owner of this voice, or I have the explicit permission of the person whose voice this is, to create and use an AI clone of it. I understand I can revoke it at any time.";
