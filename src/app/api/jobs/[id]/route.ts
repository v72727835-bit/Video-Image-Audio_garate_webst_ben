import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { GenerationJob } from "@/models/GenerationJob";
import { Generation } from "@/models/Generation";
import { User } from "@/models/User";
import { toGeneration } from "@/lib/serialize";
import { recoverStaleJobs } from "@/lib/jobs";

// Status of one of the signed-in user's generation jobs (polled by the studios).
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{24}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await connectDB();
  await recoverStaleJobs();
  const job = await GenerationJob.findOne({ _id: id, user: session.id }).select("status error meta task").lean();
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const meta = (job.meta || {}) as { generationId?: string; result?: unknown };
  const fresh = await User.findById(session.id).select("credits").lean();
  const credits = (fresh as { credits?: number } | null)?.credits ?? 0;

  if (job.status === "succeeded") {
    const gen = meta.generationId ? await Generation.findById(meta.generationId) : null;
    // Some tools (transcription) return data instead of a stored generation.
    if (!gen && meta.result === undefined) {
      return NextResponse.json({ status: "running" }); // finishing touches still being written
    }
    return NextResponse.json({
      status: "succeeded",
      generation: gen ? toGeneration(gen) : null,
      result: meta.result ?? null,
      credits,
    });
  }
  if (job.status === "failed" || job.status === "refunded") {
    return NextResponse.json({ status: "failed", error: job.error || "Generation failed", credits });
  }
  return NextResponse.json({ status: "running", task: job.task });
}
