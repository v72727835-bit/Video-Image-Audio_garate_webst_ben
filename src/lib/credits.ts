import { connectDB } from "./db";
import { User } from "@/models/User";
import { CreditLedger, LEDGER_TYPES } from "@/models/CreditLedger";

type EntryType = (typeof LEDGER_TYPES)[number];

export interface ApplyArgs {
  userId: string;
  type: EntryType;
  credits: number; // signed delta
  reason?: string;
  actor?: string;
  jobId?: string;
  projectId?: string;
  key?: string; // idempotency key — the same key never applies twice
}

export interface ApplyResult {
  ok: boolean;
  duplicate?: boolean;
  error?: "insufficient" | "user_not_found" | "failed";
  balance?: number;
}

function isDup(e: unknown) {
  return typeof e === "object" && e !== null && (e as { code?: number }).code === 11000;
}

/** Legacy users have a balance but no ledger rows. Snapshot it once so the
 *  ledger always sums to the real balance. */
export async function ensureOpening(userId: string) {
  await connectDB();
  if (await CreditLedger.exists({ user: userId })) return;
  const u = await User.findById(userId).select("credits");
  if (!u) return;
  try {
    await CreditLedger.create({
      user: userId,
      type: "opening",
      credits: u.credits,
      balanceAfter: u.credits,
      idempotencyKey: `opening:${userId}`,
      reason: "Opening balance",
      actor: "system",
    });
  } catch (e) {
    if (!isDup(e)) throw e;
  }
}

/** Record an entry for a balance that was already set (e.g. sign-up grant). */
export async function recordInitial(
  userId: string,
  type: EntryType,
  credits: number,
  key: string,
  reason: string
) {
  await connectDB();
  const u = await User.findById(userId).select("credits");
  try {
    await CreditLedger.create({
      user: userId,
      type,
      credits,
      balanceAfter: u?.credits ?? credits,
      idempotencyKey: key,
      reason,
      actor: "system",
    });
  } catch (e) {
    if (!isDup(e)) throw e;
  }
}

/** The single entry point that changes a balance. Atomic on the user document,
 *  idempotent by key, and never lets the balance go below zero. */
export async function applyEntry(a: ApplyArgs): Promise<ApplyResult> {
  await connectDB();

  if (a.key) {
    const existing = await CreditLedger.findOne({ idempotencyKey: a.key });
    if (existing) return { ok: true, duplicate: true, balance: existing.balanceAfter };
  }

  await ensureOpening(a.userId);

  const filter: Record<string, unknown> = { _id: a.userId };
  if (a.credits < 0) filter.credits = { $gte: -a.credits };

  const updated = await User.findOneAndUpdate(filter, { $inc: { credits: a.credits } }, { new: true });
  if (!updated) {
    const exists = await User.exists({ _id: a.userId });
    return { ok: false, error: exists ? "insufficient" : "user_not_found" };
  }

  try {
    await CreditLedger.create({
      user: a.userId,
      type: a.type,
      credits: a.credits,
      balanceAfter: updated.credits,
      job: a.jobId,
      project: a.projectId,
      idempotencyKey: a.key,
      reason: a.reason || "",
      actor: a.actor || "system",
    });
  } catch (e) {
    // Lost a race with an identical request: undo our balance change.
    await User.updateOne({ _id: a.userId }, { $inc: { credits: -a.credits } });
    if (isDup(e)) return { ok: true, duplicate: true };
    return { ok: false, error: "failed" };
  }
  return { ok: true, balance: updated.credits };
}

/* ---------------- job-level helpers: reserve → settle / refund ---------------- */

export async function reserveCredits(
  userId: string,
  jobId: string,
  credits: number,
  reason: string,
  projectId?: string
) {
  return applyEntry({
    userId,
    type: "reserve",
    credits: -Math.abs(credits),
    reason,
    jobId,
    projectId,
    key: `job:${jobId}:reserve`,
  });
}

/** Charge the real amount (capped at what was reserved) and give back the rest. */
export async function settleCredits(
  userId: string,
  jobId: string,
  reserved: number,
  actual: number,
  projectId?: string
) {
  await connectDB();
  if (await CreditLedger.exists({ idempotencyKey: `job:${jobId}:refund` })) {
    return { ok: false as const, error: "already_refunded" as const };
  }
  const used = Math.min(Math.max(0, actual), reserved);
  const overrun = Math.max(0, actual - reserved);
  const unused = reserved - used;

  await applyEntry({
    userId,
    type: "settle",
    credits: 0,
    reason: `Actual usage ${used} credits`,
    jobId,
    projectId,
    key: `job:${jobId}:settle`,
  });
  if (unused > 0) {
    await applyEntry({
      userId,
      type: "release",
      credits: unused,
      reason: `Unused reservation returned (${unused})`,
      jobId,
      projectId,
      key: `job:${jobId}:release`,
    });
  }
  return { ok: true as const, used, released: unused, overrun };
}

/** Return the whole reservation after a failed job. */
export async function refundCredits(
  userId: string,
  jobId: string,
  reserved: number,
  reason: string,
  projectId?: string
) {
  await connectDB();
  if (await CreditLedger.exists({ idempotencyKey: `job:${jobId}:settle` })) {
    return { ok: false as const, error: "already_settled" as const, refunded: 0 };
  }
  if (!(await CreditLedger.exists({ idempotencyKey: `job:${jobId}:reserve` }))) {
    return { ok: true as const, refunded: 0 };
  }
  const r = await applyEntry({
    userId,
    type: "refund",
    credits: Math.abs(reserved),
    reason,
    jobId,
    projectId,
    key: `job:${jobId}:refund`,
  });
  return { ok: r.ok, refunded: r.ok && !r.duplicate ? Math.abs(reserved) : 0 };
}

/* ---------------- reconciliation ---------------- */

export async function reconcileLedger() {
  await connectDB();
  const sums = await CreditLedger.aggregate([
    { $group: { _id: "$user", sum: { $sum: "$credits" }, entries: { $sum: 1 } } },
  ]);
  const byUser = new Map<string, number>(sums.map((s: { _id: unknown; sum: number }) => [String(s._id), s.sum]));
  const users = await User.find().select("name email credits");

  const mismatches: { id: string; email: string; ledger: number; balance: number; diff: number }[] = [];
  let checked = 0;
  let untouched = 0;
  for (const u of users) {
    const id = String(u._id);
    if (!byUser.has(id)) {
      untouched++;
      continue;
    }
    checked++;
    const ledger = byUser.get(id) as number;
    if (ledger !== u.credits) {
      mismatches.push({ id, email: u.email, ledger, balance: u.credits, diff: u.credits - ledger });
    }
  }
  return { checked, untouched, mismatches, ok: mismatches.length === 0 };
}
