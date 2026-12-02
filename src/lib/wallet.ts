import { connectDB } from "./db";
import { User } from "@/models/User";
import { CreditLedger } from "@/models/CreditLedger";
import { GenerationJob } from "@/models/GenerationJob";
import { getSetting } from "./settings";

export interface WalletSummary {
  available: number;
  reservedNow: number;
  granted: number;
  purchased: number;
  returned: number;
  consumed: number;
  monthSpent: number;
  monthlyBudget: number;
  planAllowance: number;
  inrPerCredit: number;
}

const PLAN_ALLOWANCE: Record<string, number> = {
  free: 150,
  starter: 1000,
  premium: 4000,
  business: 12000,
};

/** A user-facing view of the credit wallet, computed from the append-only ledger. */
export async function walletSummary(userId: string): Promise<WalletSummary> {
  await connectDB();
  const user = await User.findById(userId).select("credits plan monthlyBudget");
  const agg = (await CreditLedger.aggregate([
    { $match: { user: user?._id } },
    { $group: { _id: "$type", total: { $sum: "$credits" } } },
  ])) as { _id: string; total: number }[];
  const byType = Object.fromEntries(agg.map((a) => [a._id, a.total]));

  const granted = (byType.grant || 0) + (byType.opening || 0) + Math.max(0, byType.adjust || 0);
  const purchased = byType.purchase || 0;
  const returned = (byType.release || 0) + (byType.refund || 0);
  const reservedGross = -(byType.reserve || 0);
  const consumed = Math.max(0, reservedGross - returned);

  // Credits held right now by in-flight jobs.
  const active = await GenerationJob.find({
    user: userId,
    status: { $in: ["queued", "running"] },
  }).select("reservedCredits");
  const reservedNow = active.reduce((s, j) => s + (j.reservedCredits || 0), 0);

  // Spend so far this month.
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);
  const month = await GenerationJob.find({
    user: userId,
    createdAt: { $gte: startOfMonth },
    status: { $in: ["running", "succeeded"] },
  }).select("status actualCredits reservedCredits");
  const monthSpent = month.reduce(
    (s, j) => s + (j.status === "succeeded" ? j.actualCredits || 0 : j.reservedCredits || 0),
    0
  );

  return {
    available: user?.credits ?? 0,
    reservedNow,
    granted,
    purchased,
    returned,
    consumed,
    monthSpent,
    monthlyBudget: (user as { monthlyBudget?: number })?.monthlyBudget || 0,
    planAllowance: PLAN_ALLOWANCE[user?.plan || "free"] || 0,
    inrPerCredit: await getSetting("INR_PER_CREDIT"),
  };
}

const TX_LABEL: Record<string, string> = {
  opening: "Opening balance",
  grant: "Free credits",
  purchase: "Purchase",
  adjust: "Admin adjustment",
  reserve: "Held for a job",
  settle: "Usage recorded",
  release: "Unused credits returned",
  refund: "Refund (failed job)",
};

export async function walletTransactions(userId: string, limit = 50) {
  await connectDB();
  const rows = await CreditLedger.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate({ path: "project", select: "title" });
  return rows.map((r) => {
    const x = r as typeof r & { createdAt?: Date; project?: { title?: string } };
    return {
      id: String(r._id),
      type: r.type,
      label: TX_LABEL[r.type] || r.type,
      credits: r.credits,
      balanceAfter: r.balanceAfter,
      reason: r.reason || "",
      project: x.project?.title || "",
      createdAt: x.createdAt?.toISOString(),
    };
  });
}
