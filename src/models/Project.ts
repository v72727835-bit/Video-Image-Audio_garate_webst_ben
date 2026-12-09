import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

const qcSchema = new Schema(
  {
    passed: Boolean,
    score: Number,
    checks: [{ _id: false, name: String, pass: Boolean, detail: String }],
    at: String,
  },
  { _id: false }
);

const versionSchema = new Schema(
  {
    version: Number,
    clipFile: String,
    model: String,
    mock: Boolean,
    qcScore: Number,
    prompt: String,
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const sceneSchema = new Schema(
  {
    sid: { type: String, required: true }, // stable id — survives re-ordering
    index: { type: Number, required: true },
    title: { type: String, default: "" },
    narration: { type: String, default: "" },
    prompt: { type: String, default: "" },
    camera: { type: String, default: "" },
    duration: { type: Number, default: 4 },
    status: { type: String, enum: ["pending", "generating", "done", "failed"], default: "pending" },
    version: { type: Number, default: 0 },
    clipFile: { type: String, default: "" },
    model: { type: String, default: "" },
    mock: { type: Boolean, default: false },
    qc: { type: qcSchema },
    error: { type: String, default: "" },
    jobId: { type: String, default: "" },
    creditsUsed: { type: Number, default: 0 },
    versions: { type: [versionSchema], default: [] },
  },
  { _id: false }
);

const projectSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, default: "Untitled project" },
    brief: { type: String, required: true },
    tone: { type: String, enum: ["cinematic", "calm", "upbeat", "dramatic"], default: "cinematic" },
    aspectRatio: { type: String, enum: ["16:9", "9:16", "1:1"], default: "16:9" },
    music: { type: Boolean, default: true },
    captions: { type: Boolean, default: true },
    voice: { type: Boolean, default: false },
    quality: { type: String, enum: ["480p", "720p", "1080p"], default: "720p" },
    fps: { type: Number, enum: [24, 30], default: 24 },

    scenes: { type: [sceneSchema], default: [] },

    status: {
      type: String,
      enum: ["draft", "rendering", "assembling", "ready", "failed"],
      default: "draft",
      index: true,
    },
    step: { type: String, default: "" }, // human-readable progress line
    progressAt: { type: Date },
    error: { type: String, default: "" },

    final: {
      version: { type: Number, default: 0 },
      file: { type: String, default: "" },
      srtFile: { type: String, default: "" },
      duration: { type: Number, default: 0 },
      size: { type: Number, default: 0 },
      captions: { type: String, default: "" },
      hasAudio: { type: Boolean, default: false },
      mock: { type: Boolean, default: false },
      qc: { type: qcSchema },
      builtAt: { type: Date },
      history: { type: [{ _id: false, version: Number, file: String, builtAt: Date }], default: [] },
    },

    publish: {
      status: { type: String, enum: ["none", "requested", "approved", "rejected"], default: "none" },
      token: { type: String, default: "" },
      requestedAt: { type: Date },
      decidedAt: { type: Date },
      decidedBy: { type: String, default: "" },
      note: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

export type ProjectDoc = InferSchemaType<typeof projectSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Project = models.Project || model("Project", projectSchema);
