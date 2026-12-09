import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { errorResponse } from "@/lib/http";

/** The signed-in user's own analytics for the last `days` days (7–365). */
export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const days = Math.min(365, Math.max(7, Number(new URL(req.url).searchParams.get("days")) || 180));
    const since = new Date(Date.now() - days * 86400_000);
    const prevSince = new Date(since.getTime() - days * 86400_000);
    await connectDB();
    const uid = new mongoose.Types.ObjectId(session.id);

    const gens = await Generation.find({ user: uid, createdAt: { $gte: since } })
      .select("kind model aspectRatio prompt creditsUsed createdAt status mock")
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean();
    const prevCount = await Generation.countDocuments({ user: uid, createdAt: { $gte: prevSince, $lt: since } });
    const jobs = await GenerationJob.find({ user: uid, createdAt: { $gte: since } })
      .select("status latencyMs actualCredits task")
      .limit(10000)
      .lean()
      .catch(() => [] as never[]);

    // monthly (or weekly for short ranges) buckets
    const weekly = days <= 60;
    const bucketMs = weekly ? 7 * 86400_000 : 30 * 86400_000;
    const nb = Math.max(1, Math.ceil(days / (weekly ? 7 : 30)));
    const labels: string[] = [];
    for (let i = nb - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * bucketMs);
      labels.push(weekly ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : d.toLocaleDateString("en-IN", { month: "short" }));
    }
    const series: Record<string, number[]> = { video: Array(nb).fill(0), image: Array(nb).fill(0), audio: Array(nb).fill(0) };
    const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
    const modelCount = new Map<string, number>();
    const aspectCount = new Map<string, number>();
    const promptCount = new Map<string, number>();
    let credits = 0;
    for (const g of gens) {
      const t = new Date(g.createdAt as Date).getTime();
      const idx = nb - 1 - Math.floor((Date.now() - t) / bucketMs);
      if (idx >= 0 && series[g.kind]) series[g.kind][idx]++;
      const d = new Date(t);
      heat[(d.getDay() + 6) % 7][d.getHours()]++;
      const m = (g.model || "unknown").split(" · ")[0].slice(0, 40);
      modelCount.set(m, (modelCount.get(m) || 0) + 1);
      if (g.kind !== "audio") aspectCount.set(g.aspectRatio || "16:9", (aspectCount.get(g.aspectRatio || "16:9") || 0) + 1);
      const p = String(g.prompt || "").trim().toLowerCase().slice(0, 90);
      if (p) promptCount.set(p, (promptCount.get(p) || 0) + 1);
      credits += g.creditsUsed || 0;
    }
    const done = jobs.filter((j) => j.status === "succeeded");
    const failed = jobs.filter((j) => j.status === "failed" || j.status === "refunded").length;
    const avgLatency = done.length ? done.reduce((s, j) => s + (j.latencyMs || 0), 0) / done.length / 1000 : 0;
    const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

    return NextResponse.json({
      days,
      labels,
      series,
      total: gens.length,
      prevTotal: prevCount,
      credits,
      avgLatencySec: Math.round(avgLatency * 10) / 10,
      failRate: jobs.length ? Math.round((failed / jobs.length) * 1000) / 10 : 0,
      jobs: jobs.length,
      models: top(modelCount, 6).map(([label, value]) => ({ label, value })),
      aspects: top(aspectCount, 5).map(([label, value]) => ({ label, value })),
      prompts: top(promptCount, 5).map(([text, runs]) => ({ text, runs })),
      heat,
      recent: gens.slice(0, 500).map((g) => ({
        date: new Date(g.createdAt as Date).toISOString(), kind: g.kind, model: g.model, aspect: g.aspectRatio,
        credits: g.creditsUsed || 0, status: g.status, prompt: String(g.prompt || "").slice(0, 300),
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
