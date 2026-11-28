/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { Project } from "@/models/Project";
import { getOwnedProject, serializeProject } from "@/lib/projectView";
import { startRender, useSceneVersion } from "@/lib/pipeline";
import { JobError } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";

/** Regenerate ONE scene (optionally with a new prompt). The previous version
 *  is kept, and the final video is rebuilt when the scene is ready. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; sid: string }> }) {
  try {
    const { id, sid } = await ctx.params;
    const project = await getOwnedProject(id);
    const scene = project.scenes.find((s: any) => s.sid === sid);
    if (!scene) throw new JobError("Scene not found.", 404, "not_found");
    const b = await req.json().catch(() => ({}));

    if (typeof b.prompt === "string" && b.prompt.trim()) {
      await Project.updateOne(
        { _id: id, user: project.user },
        { $set: { "scenes.$[s].prompt": b.prompt.trim().slice(0, 800) } },
        { arrayFilters: [{ "s.sid": sid }] }
      );
    }
    const r = await startRender({
      projectId: id,
      userId: String(project.user),
      sceneIndexes: [scene.index],
      confirm: Boolean(b.confirm),
    });
    return NextResponse.json({ started: true, estimate: r.estimate }, { status: 202 });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Switch a scene back to an earlier version: { useVersion: n } */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string; sid: string }> }) {
  try {
    const { id, sid } = await ctx.params;
    const project = await getOwnedProject(id);
    if (project.status === "rendering" || project.status === "assembling") {
      throw new JobError("Wait for the current render to finish.", 409, "busy");
    }
    const b = await req.json();
    await useSceneVersion(id, String(project.user), sid, Number(b.useVersion));
    const fresh = await getOwnedProject(id);
    return NextResponse.json({ project: serializeProject(fresh) });
  } catch (e) {
    return errorResponse(e);
  }
}
