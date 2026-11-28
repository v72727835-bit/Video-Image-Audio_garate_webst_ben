import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

// Append-only audit trail: who did what, with the old and new value and a
// reason where one is required. Entries can't be edited or deleted through
// the application, so history can't be silently rewritten.
const activitySchema = new Schema(
  {
    actor: { type: String, required: true }, // admin email
    action: { type: String, required: true }, // e.g. "model.update"
    target: { type: String, default: "" }, // human-readable target
    reason: { type: String, default: "" },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const blocked = [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findOneAndReplace",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const;
for (const op of blocked) {
  activitySchema.pre(op as never, function () {
    throw new Error("The audit log is append-only.");
  });
}

export type ActivityDoc = InferSchemaType<typeof activitySchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ActivityLog = models.ActivityLog || model("ActivityLog", activitySchema);
