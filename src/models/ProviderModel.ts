import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

// A model offered by a provider, with its price, limits and live health.
const providerModelSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    provider: { type: String, required: true }, // leonardo | elevenlabs | mock
    name: { type: String, required: true },
    task: { type: String, enum: ["image", "video", "voice", "music"], required: true, index: true },
    tier: { type: String, enum: ["budget", "standard", "premium"], default: "standard" },
    unit: { type: String, enum: ["image", "second"], default: "second" },
    creditsPerUnit: { type: Number, default: 1 },
    requiresKey: { type: String, default: "" }, // AppConfig/env key name, "" = none
    minPlan: { type: String, enum: ["free", "starter", "premium", "business"], default: "free" },
    priority: { type: Number, default: 50 }, // lower runs first
    qualityScore: { type: Number, default: 7 },
    enabled: { type: Boolean, default: true }, // kill switch
    killReason: { type: String, default: "" },
    notes: { type: String, default: "" },

    // health / economics
    calls: { type: Number, default: 0 },
    failures: { type: Number, default: 0 },
    consecutiveFailures: { type: Number, default: 0 },
    totalLatencyMs: { type: Number, default: 0 },
    lastError: { type: String, default: "" },
    lastErrorAt: { type: Date },
    disabledUntil: { type: Date }, // circuit breaker cool-down
    priceUpdatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export type ProviderModelDoc = InferSchemaType<typeof providerModelSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ProviderModel = models.ProviderModel || model("ProviderModel", providerModelSchema);
