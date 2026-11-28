import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

const resultSchema = new Schema(
  {
    id: String,
    group: String,
    title: String,
    status: { type: String, enum: ["pass", "fail"] },
    detail: String,
    ms: Number,
  },
  { _id: false }
);

const selfTestSchema = new Schema(
  {
    by: { type: String, default: "" },
    status: { type: String, enum: ["running", "done"], default: "running" },
    startedAt: { type: Date, default: Date.now },
    finishedAt: { type: Date },
    results: { type: [resultSchema], default: [] },
  },
  { timestamps: false }
);

export type SelfTestDoc = InferSchemaType<typeof selfTestSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SelfTestRun = models.SelfTestRun || model("SelfTestRun", selfTestSchema);
