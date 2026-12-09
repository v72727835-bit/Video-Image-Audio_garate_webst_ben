import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

/** An ad campaign draft package. External launch always requires explicit
 *  authorization — the platform never spends ad money on its own (v2.1 §8). */
const campaignSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, default: "Untitled campaign" },
    goal: {
      type: String,
      enum: ["sales", "awareness", "leads", "installs", "traffic", "engagement"],
      default: "sales",
    },
    product: { type: String, default: "" },
    category: { type: String, default: "" },
    audience: {
      location: { type: String, default: "" },
      ageMin: { type: Number, default: 18 },
      ageMax: { type: Number, default: 45 },
      gender: { type: String, default: "all" },
      interests: { type: [String], default: [] },
    },
    budget: {
      daily: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
      days: { type: Number, default: 30 },
      currency: { type: String, default: "INR" },
    },
    platforms: { type: [String], default: [] },
    /** Ad setup chosen in the studio (format, ratio, CTA, schedule, bidding). */
    setup: { type: Schema.Types.Mixed, default: {} },
    creative: {
      hooks: { type: [String], default: [] },
      scripts: { type: [String], default: [] },
      ctas: { type: [String], default: [] },
      adCopy: { type: [String], default: [] },
      assetIds: { type: [Schema.Types.ObjectId], default: [] },
    },
    status: {
      type: String,
      enum: ["draft", "ready", "approved", "rejected"],
      default: "draft",
      index: true,
    },
    // Launch is a manual, authorized action — recorded, never automatic.
    launch: {
      authorized: { type: Boolean, default: false },
      authorizedBy: { type: String, default: "" },
      note: { type: String, default: "" },
      at: { type: Date },
    },
  },
  { timestamps: true }
);

export type CampaignDoc = InferSchemaType<typeof campaignSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Campaign = models.Campaign || model("Campaign", campaignSchema);
