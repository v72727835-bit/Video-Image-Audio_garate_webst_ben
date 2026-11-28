/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Project } from "@/models/Project";
import { User } from "@/models/User";
import { getAdminSession, can } from "@/lib/adminAuth";

export async function GET() {
  const session = await getAdminSession();
  if (!can(session, "content")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    await connectDB();
    void User;
    const docs: any[] = await Project.find({ "publish.status": { $in: ["requested", "approved", "rejected"] } })
      .sort({ "publish.requestedAt": -1 })
      .limit(80)
      .populate("user", "email name")
      .lean();
    return NextResponse.json({
      items: docs.map((p) => ({
        id: String(p._id),
        title: p.title,
        user: p.user ? { email: p.user.email, name: p.user.name } : null,
        status: p.publish.status,
        requestedAt: p.publish.requestedAt,
        decidedAt: p.publish.decidedAt,
        decidedBy: p.publish.decidedBy,
        note: p.publish.note,
        duration: p.final?.duration || 0,
        mock: Boolean(p.final?.mock),
        version: p.final?.version || 0,
        hasVideo: Boolean(p.final?.file),
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
