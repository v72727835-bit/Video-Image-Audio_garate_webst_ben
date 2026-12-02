/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Payment } from "@/models/Payment";
import { GenerationJob } from "@/models/GenerationJob";
import { User } from "@/models/User";
import { getAdminSession, canAny } from "@/lib/adminAuth";
import { getSetting } from "@/lib/settings";
import { listModels } from "@/lib/providers";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET() {
  const session = await getAdminSession();
  if (!canAny(session, "ops", "finance")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    await connectDB();
    const [gstPct, feePct, opex] = await Promise.all([
      getSetting("GST_PCT"),
      getSetting("GATEWAY_FEE_PCT"),
      getSetting("MONTHLY_OPEX_INR"),
    ]);

    const paid: any[] = await Payment.find({ status: "paid" }).lean();
    const revenue = paid.reduce((s, p) => s + (p.amount || 0), 0) / 100; // INR, gross
    const creditsIssued = paid.reduce((s, p) => s + (p.credits || 0), 0);
    const gst = revenue * (gstPct / (100 + gstPct)); // GST is included in the price
    const gatewayFees = revenue * (feePct / 100);

    const jobTotals = await GenerationJob.aggregate([
      { $match: { status: "succeeded" } },
      { $group: { _id: null, apiCost: { $sum: "$costInr" }, credits: { $sum: "$actualCredits" } } },
    ]);
    const apiCost = jobTotals[0]?.apiCost || 0;
    const creditsUsed = jobTotals[0]?.credits || 0;

    // value of one credit to the customer: what they paid per credit bought
    const revPerCredit = creditsIssued > 0 ? (revenue - gst) / creditsIssued : 1499 / 1.18 / 4500;
    const contribution = revenue - gst - gatewayFees - apiCost - opex;

    // plan economics
    const plans = ["starter", "premium", "business"];
    const planRows = [];
    for (const plan of plans) {
      const pp = paid.filter((p) => p.plan === plan);
      const rev = pp.reduce((s, p) => s + p.amount, 0) / 100;
      const issued = pp.reduce((s, p) => s + p.credits, 0);
      const subs = await User.countDocuments({ plan, planExpiry: { $gt: new Date() } });
      const usage = await GenerationJob.aggregate([
        { $match: { status: "succeeded" } },
        { $lookup: { from: "users", localField: "user", foreignField: "_id", as: "u" } },
        { $unwind: "$u" },
        { $match: { "u.plan": plan } },
        { $group: { _id: null, credits: { $sum: "$actualCredits" }, cost: { $sum: "$costInr" } } },
      ]);
      const cost = usage[0]?.cost || 0;
      const net = rev - rev * (gstPct / (100 + gstPct)) - rev * (feePct / 100);
      planRows.push({
        plan,
        subscribers: subs,
        payments: pp.length,
        revenue: r2(rev),
        creditsIssued: issued,
        creditsUsed: usage[0]?.credits || 0,
        apiCost: r2(cost),
        contribution: r2(net - cost),
        marginPct: net > 0 ? r2(((net - cost) / net) * 100) : null,
      });
    }

    // model economics
    const models: any[] = await listModels();
    const byModel = await GenerationJob.aggregate([
      {
        $group: {
          _id: "$modelKey",
          jobs: { $sum: 1 },
          ok: { $sum: { $cond: [{ $eq: ["$status", "succeeded"] }, 1, 0] } },
          bad: { $sum: { $cond: [{ $in: ["$status", ["failed", "refunded"]] }, 1, 0] } },
          credits: { $sum: "$actualCredits" },
          cost: { $sum: "$costInr" },
          latency: { $sum: "$latencyMs" },
          timed: { $sum: { $cond: [{ $gt: ["$latencyMs", 0] }, 1, 0] } },
        },
      },
    ]);
    const modelRows = byModel
      .filter((m: any) => m._id)
      .map((m: any) => {
        const def = models.find((x) => x.key === m._id);
        const value = m.credits * revPerCredit;
        return {
          key: m._id,
          name: def?.name || m._id,
          task: def?.task || "",
          jobs: m.jobs,
          failureRate: m.jobs ? r2((m.bad / m.jobs) * 100) : 0,
          avgLatencyMs: m.timed ? Math.round(m.latency / m.timed) : 0,
          creditsCharged: m.credits,
          apiCost: r2(m.cost),
          estValue: r2(value),
          estMargin: r2(value - m.cost),
          priceUpdatedAt: def?.priceUpdatedAt || null,
        };
      })
      .sort((a: any, b: any) => b.jobs - a.jobs);

    return NextResponse.json({
      assumptions: { gstPct, feePct, opex, revPerCredit: r2(revPerCredit * 1000) / 1000 },
      overview: {
        revenue: r2(revenue),
        gst: r2(gst),
        gatewayFees: r2(gatewayFees),
        apiCost: r2(apiCost),
        opex: r2(opex),
        contribution: r2(contribution),
        creditsIssued,
        creditsUsed,
        paidCount: paid.length,
      },
      plans: planRows,
      models: modelRows,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
