import crypto from "crypto";
import { NextResponse } from "next/server";
import { Project } from "@/models/Project";
import { getOwnedProject, serializeProject } from "@/lib/projectView";
import { JobError } from "@/lib/jobs";
import { logAgent } from "@/lib/agents";
import { errorResponse } from "@/lib/http";

/** Public sharing is gated: the owner requests it, an admin approves it. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = await getOwnedProject(id);
    const { action } = await req.json();

    if (action === "request") {
      if (!project.final?.file) {
        throw new JobError("Render the video first, then request to publish.", 400, "no_final");
      }
      if (project.publish?.status === "requested") {
        throw new JobError("Your publish request is already waiting for approval.", 409, "pending");
      }
      project.publish = {
        status: "requested",
        token: crypto.randomBytes(16).toString("hex"),
        requestedAt: new Date(),
        note: "",
      };
      await project.save();
      await logAgent({ userId: String(project.user), projectId: id, role: "approval_gate", action: "publish requested" });
    } else if (action === "revoke") {
      project.publish = { status: "none", token: "", note: "" };
      await project.save();
      await logAgent({ userId: String(project.user), projectId: id, role: "approval_gate", action: "publish revoked" });
    } else {
      throw new JobError("Unknown action.", 400, "bad_request");
    }
    void Project; // model registered
    return NextResponse.json({ project: serializeProject(project) });
  } catch (e) {
    return errorResponse(e);
  }
}
