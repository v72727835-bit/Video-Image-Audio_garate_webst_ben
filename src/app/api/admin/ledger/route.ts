/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { CreditLedger } from "@/models/CreditLedger";
import { User } from "@/models/User";
import { getAdminSession, canAny } from "@/lib/adminAuth";
import { reconcileLedger } from "@/lib/credits";
import { logActivity } from "@/lib/activity";

export async function GET(req: Request) {
  const session = await getAdminSession();
  if (!canAny(session, "ops", "finance")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    await connectDB();
    void User;
    const url = new URL(req.url);
    const type = url.searchParams.get("type");
    const email = url.searchParams.get("q")?.trim();
    const q: Record<string, unknown> = {};
    if (type && type !== "all") q.type = type;
    if (email) {
      const users = await User.find({ email: { $regex: email, $options: "i" } }).select("_id").limit(50);
      q.user = { $in: users.map((u) => u._id) };
    }
    const docs = await CreditLedger.find(q).sort({ createdAt: -1 }).limit(200).populate("user", "email name");
    const sums = await CreditLedger.aggregate([{ $group: { _id: "$type", n: { $sum: 1 }, credits: { $sum: "$credits" } } }]);
    return NextResponse.json({
      summary: sums.map((s: any) => ({ type: s._id, entries: s.n, credits: s.credits })),
      items: docs.map((l: any) => ({
        id: String(l._id),
        user: l.user ? { email: l.user.email, name: l.user.name } : null,
        type: l.type,
        credits: l.credits,
        balanceAfter: l.balanceAfter,
        job: l.job ? String(l.job) : null,
        reason: l.reason,
        actor: l.actor,
        createdAt: l.createdAt,
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

/** Reconcile every balance against its ledger. */
export async function POST() {
  const session = await getAdminSession();
  if (!canAny(session, "ops", "finance")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const r = await reconcileLedger();
  await logActivity(session!.email, "ledger.reconcile", r.ok ? "balanced" : `${r.mismatches.length} mismatch(es)`);
  return NextResponse.json(r);
}
