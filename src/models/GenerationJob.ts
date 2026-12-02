import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

// One billable unit of work (an image, a video, a scene clip, narration,
// music or the final assembly). This is the "job ledger".
export const JOB_STATUS = ["queued", "running", "succeeded", "failed", "refunded"] as const;

const jobSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: "Project", index: true },
    sceneIndex: { type: Number },
    task: {
      type: String,
      enum: ["image", "video", "scene_video", "voice", "music", "assemble", "avatar"],
      required: true,
    },
    provider: { type: String, default: "" },
    modelKey: { type: String, default: "" },
    status: { type: String, enum: JOB_STATUS, default: "queued", index: true },

    estimateCredits: { type: Number, default: 0 },
    reservedCredits: { type: Number, default: 0 },
    actualCredits: { type: Number, default: 0 },
    overrun: { type: Number, default: 0 }, // actual cost above the reservation (absorbed)

    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 2 },
    error: { type: String, default: "" },
    providerJobId: { type: String, default: "" },
    fallbackFrom: { type: String, default: "" },

    // CostRecord: what the job really cost us, in INR (estimate from credit rate)
    costInr: { type: Number, default: 0 },
    latencyMs: { type: Number, default: 0 },

    idempotencyKey: { type: String, unique: true, sparse: true },
    heartbeatAt: { type: Date },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

export type JobDoc = InferSchemaType<typeof jobSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const GenerationJob = models.GenerationJob || model("GenerationJob", jobSchema);
