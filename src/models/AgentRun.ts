import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

// Execution log: which agent role / service performed which step of a job.
const agentRunSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", index: true },
    project: { type: Schema.Types.ObjectId, ref: "Project", index: true },
    job: { type: Schema.Types.ObjectId, ref: "GenerationJob" },
    role: { type: String, required: true, index: true }, // agent role key
    service: { type: String, default: "" }, // implementing module
    action: { type: String, default: "" },
    status: { type: String, enum: ["ok", "error", "skipped"], default: "ok" },
    detail: { type: String, default: "" },
    durationMs: { type: Number, default: 0 },

    // Typed task contract (v2.1 §6 agent communication contract).
    traceId: { type: String, default: "", index: true },
    taskId: { type: String, default: "" },
    parentTaskId: { type: String, default: "" },
    taskType: { type: String, default: "" },
    budgetLimit: { type: Number, default: 0 },
    schemaVersion: { type: String, default: "1.0" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export type AgentRunDoc = InferSchemaType<typeof agentRunSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const AgentRun = models.AgentRun || model("AgentRun", agentRunSchema);
