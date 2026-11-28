import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Project } from "@/models/Project";
import { getAdminSession, can } from "@/lib/adminAuth";
import { logActivity } from "@/lib/activity";
import { logAgent } from "@/lib/agents";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!can(session, "content")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { id } = await ctx.params;
    const { action, note } = await req.json();
    if (!["approve", "reject"].includes(action)) {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
    if (action === "reject" && String(note || "").trim().length < 3) {
      return NextResponse.json({ error: "Tell the user why it was not approved." }, { status: 400 });
    }
    await connectDB();
    const p = await Project.findById(id);
    if (!p || p.publish?.status !== "requested") {
      return NextResponse.json({ error: "No pending request for this project." }, { status: 404 });
    }
    p.publish.status = action === "approve" ? "approved" : "rejected";
    p.publish.decidedAt = new Date();
    p.publish.decidedBy = session!.email;
    p.publish.note = String(note || "").slice(0, 300);
    if (action === "reject") p.publish.token = "";
    await p.save();
    await logActivity(session!.email, `publish.${action}`, p.title, { project: id }, String(note || ""));
    await logAgent({ userId: String(p.user), projectId: id, role: "approval_gate", action: `publish ${action}d`, detail: session!.email });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
