import { NextResponse } from "next/server";
import { getAdminSession, can } from "@/lib/adminAuth";
import { computeMatrix } from "@/lib/compliance";
import { connectDB } from "@/lib/db";
import { SelfTestRun } from "@/models/SelfTestRun";
import { runSelfTest } from "@/lib/selftest";
import { demoContext } from "@/lib/providers";
import { logActivity } from "@/lib/activity";

export const maxDuration = 60;

export async function GET() {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    return NextResponse.json(await computeMatrix());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

/** Start the self-test in the background (it runs a real project end to end,
 *  so it takes a while). Poll GET for progress. */
export async function POST() {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await connectDB();

  const active = await SelfTestRun.findOne({ status: "running", startedAt: { $gt: new Date(Date.now() - 10 * 60_000) } });
  if (active) return NextResponse.json({ id: String(active._id), alreadyRunning: true });

  // a run orphaned by a restart must not block new runs
  await SelfTestRun.updateMany({ status: "running" }, { $set: { status: "done", finishedAt: new Date() } });
  const doc = await SelfTestRun.create({ by: session!.email, status: "running" });
  await logActivity(session!.email, "selftest.run", "compliance self-test");

  // demo-only routing for everything started inside this call chain
  void demoContext.run({ demo: true }, () =>
    runSelfTest(String(doc._id)).catch(async () => {
      await SelfTestRun.updateOne({ _id: doc._id }, { $set: { status: "done", finishedAt: new Date() } });
    })
  );
  return NextResponse.json({ id: String(doc._id) }, { status: 202 });
}
