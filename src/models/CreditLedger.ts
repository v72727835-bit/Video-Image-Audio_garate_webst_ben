import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

// Append-only record of every change to a user's credit balance.
// Entries are never updated or deleted (enforced by the hooks below), so the
// ledger can always be reconciled against users.credits.
export const LEDGER_TYPES = [
  "opening", // snapshot of a legacy balance when the ledger first touches a user
  "grant", // free credits (sign-up)
  "purchase", // paid plan / top-up
  "adjust", // manual admin correction
  "reserve", // credits held for a job (negative)
  "settle", // marker: actual usage recorded for a job (0)
  "release", // unused part of a reservation returned (positive)
  "refund", // whole reservation returned after a failed job (positive)
] as const;

const ledgerSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: LEDGER_TYPES, required: true },
    credits: { type: Number, required: true }, // signed delta applied to the balance
    balanceAfter: { type: Number, required: true },
    job: { type: Schema.Types.ObjectId, ref: "GenerationJob", index: true },
    project: { type: Schema.Types.ObjectId, ref: "Project" },
    idempotencyKey: { type: String, unique: true, sparse: true },
    reason: { type: String, default: "" },
    actor: { type: String, default: "system" },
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
  ledgerSchema.pre(op as never, function () {
    throw new Error("The credit ledger is append-only.");
  });
}

export type LedgerDoc = InferSchemaType<typeof ledgerSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const CreditLedger = models.CreditLedger || model("CreditLedger", ledgerSchema);
