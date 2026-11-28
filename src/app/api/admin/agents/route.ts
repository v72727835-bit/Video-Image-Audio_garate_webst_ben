/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { AgentRun } from "@/models/AgentRun";
import { getAdminSession, can } from "@/lib/adminAuth";
import { AGENT_ROLES } from "@/lib/agents";
import {
  loadBlueprintRoles, saveBlueprintRoles, parseBlueprintRoles, mapBlueprintRoles, blueprintSummary,
} from "@/lib/blueprintRoles";
import { logActivity } from "@/lib/activity";

export async function GET() {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    await connectDB();
    const stats: any[] = await AgentRun.aggregate([
      {
        $group: {
          _id: "$role",
          runs: { $sum: 1 },
          errors: { $sum: { $cond: [{ $eq: ["$status", "error"] }, 1, 0] } },
          skipped: { $sum: { $cond: [{ $eq: ["$status", "skipped"] }, 1, 0] } },
          avgMs: { $avg: "$durationMs" },
          last: { $max: "$createdAt" },
        },
      },
    ]);
    const byRole = new Map(stats.map((s) => [s._id, s]));
    const registry = AGENT_ROLES.map((r) => {
      const s = byRole.get(r.key);
      return {
        ...r,
        runs: s?.runs || 0,
        errors: s?.errors || 0,
        skipped: s?.skipped || 0,
        avgMs: s ? Math.round(s.avgMs) : 0,
        lastRun: s?.last || null,
      };
    });

    const blueprint = mapBlueprintRoles(await loadBlueprintRoles());
    const recent: any[] = await AgentRun.find().sort({ createdAt: -1 }).limit(60).lean();

    return NextResponse.json({
      registry,
      blueprint,
      summary: blueprintSummary(blueprint),
      recent: recent.map((r) => ({
        id: String(r._id),
        role: r.role,
        service: r.service,
        action: r.action,
        status: r.status,
        detail: r.detail,
        project: r.project ? String(r.project) : null,
        job: r.job ? String(r.job) : null,
        durationMs: r.durationMs,
        createdAt: r.createdAt,
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

/** Import the official role list from the blueprint (45 production + 15 growth). */
export async function POST(req: Request) {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { text } = await req.json();
    const roles = parseBlueprintRoles(String(text || ""));
    await saveBlueprintRoles(roles);
    await logActivity(session!.email, "agents.import", `${roles.length} roles`);
    return NextResponse.json({ ok: true, count: roles.length });
  } catch {
    return NextResponse.json({ error: "Could not read that list. Use one role per line, or a JSON array." }, { status: 400 });
  }
}
