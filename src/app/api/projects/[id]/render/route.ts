import { NextResponse } from "next/server";
import { getOwnedProject } from "@/lib/projectView";
import { startRender } from "@/lib/pipeline";
import { errorResponse } from "@/lib/http";

export const maxDuration = 60;

/** Start rendering every scene that isn't done yet (then assemble the MP4).
 *  Returns immediately; poll GET /api/projects/:id for progress. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = await getOwnedProject(id, true);
    const b = await req.json().catch(() => ({}));
    const r = await startRender({
      projectId: id,
      userId: String(project.user),
      confirm: Boolean(b.confirm),
    });
    return NextResponse.json({ started: true, estimate: r.estimate }, { status: 202 });
  } catch (e) {
    return errorResponse(e);
  }
}
