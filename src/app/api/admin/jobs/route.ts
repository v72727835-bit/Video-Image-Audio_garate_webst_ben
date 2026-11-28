/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { GenerationJob } from "@/models/GenerationJob";
import { User } from "@/models/User";
import { getAdminSession, can } from "@/lib/adminAuth";
import { recoverStaleJobs } from "@/lib/jobs";
import { logActivity } from "@/lib/activity";

export async function GET(req: Request) {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    await connectDB();
    void User;
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const task = url.searchParams.get("task");
    const q: Record<string, unknown> = {};
    if (status && status !== "all") q.status = status;
    if (task && task !== "all") q.task = task;

    const [docs, byStatus, totals] = await Promise.all([
      GenerationJob.find(q).sort({ createdAt: -1 }).limit(150).populate("user", "email name"),
      GenerationJob.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      GenerationJob.aggregate([
        {
          $group: {
            _id: null,
            credits: { $sum: "$actualCredits" },
            costInr: { $sum: "$costInr" },
            latency: { $sum: "$latencyMs" },
            withLatency: { $sum: { $cond: [{ $gt: ["$latencyMs", 0] }, 1, 0] } },
            retries: { $sum: { $cond: [{ $gt: ["$attempts", 1] }, 1, 0] } },
          },
        },
      ]),
    ]);

    const counts: Record<string, number> = {};
    for (const s of byStatus) counts[s._id] = s.n;
    const t = totals[0] || { credits: 0, costInr: 0, latency: 0, withLatency: 0, retries: 0 };
    const finished = (counts.succeeded || 0) + (counts.failed || 0) + (counts.refunded || 0);

    return NextResponse.json({
      kpis: {
        total: Object.values(counts).reduce((a, b) => a + b, 0),
        running: counts.running || 0,
        succeeded: counts.succeeded || 0,
        refunded: counts.refunded || 0,
        failed: counts.failed || 0,
        successRate: finished ? Math.round(((counts.succeeded || 0) / finished) * 1000) / 10 : 100,
        credits: t.credits,
        costInr: Math.round(t.costInr * 100) / 100,
        avgLatencyMs: t.withLatency ? Math.round(t.latency / t.withLatency) : 0,
        retriedJobs: t.retries,
      },
      items: docs.map((j: any) => ({
        id: String(j._id),
        user: j.user ? { email: j.user.email, name: j.user.name } : null,
        task: j.task,
        project: j.project ? String(j.project) : null,
        provider: j.provider,
        modelKey: j.modelKey,
        fallbackFrom: j.fallbackFrom,
        status: j.status,
        estimate: j.estimateCredits,
        reserved: j.reservedCredits,
        actual: j.actualCredits,
        overrun: j.overrun,
        attempts: j.attempts,
        costInr: j.costInr,
        latencyMs: j.latencyMs,
        error: j.error,
        createdAt: j.createdAt,
        finishedAt: j.finishedAt,
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

/** Fail and refund every job that stopped responding. */
export async function POST() {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const n = await recoverStaleJobs();
  await logActivity(session!.email, "jobs.recover", `${n} job(s)`);
  return NextResponse.json({ recovered: n });
}
