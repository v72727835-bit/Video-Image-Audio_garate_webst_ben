/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { Project } from "@/models/Project";
import { User } from "@/models/User";
import { getOwnedProject, serializeProject } from "@/lib/projectView";
import { estimateProject, recoverProject, newSceneId } from "@/lib/pipeline";
import { projectDir } from "@/lib/storage";
import { JobError } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    let project = await getOwnedProject(id);
    if (await recoverProject(project)) project = await getOwnedProject(id);
    const out: any = { project: serializeProject(project) };

    if (new URL(req.url).searchParams.get("estimate") === "1") {
      try {
        const user = await User.findById(project.user);
        const e = await estimateProject(project.toObject(), user?.plan || "free");
        out.estimate = { ...e, balance: user?.credits ?? 0 };
      } catch (err) {
        out.estimateError = {
          message: err instanceof Error ? err.message : "Could not estimate",
          code: err instanceof JobError ? err.code : "error",
        };
      }
    }
    return NextResponse.json(out);
  } catch (e) {
    return errorResponse(e);
  }
}

const clampSecs = (n: unknown) => Math.min(10, Math.max(3, Math.round(Number(n) || 4)));

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = await getOwnedProject(id);
    if (project.status === "rendering" || project.status === "assembling") {
      throw new JobError("Wait for the current render to finish before editing.", 409, "busy");
    }
    const b = await req.json();

    if (typeof b.title === "string" && b.title.trim()) project.title = b.title.trim().slice(0, 120);
    if (["cinematic", "calm", "upbeat", "dramatic"].includes(b.tone)) project.tone = b.tone;
    if (["16:9", "9:16", "1:1"].includes(b.aspectRatio)) project.aspectRatio = b.aspectRatio;
    if (typeof b.music === "boolean") project.music = b.music;
    if (typeof b.captions === "boolean") project.captions = b.captions;
    if (typeof b.voice === "boolean") project.voice = b.voice;

    // edit existing scenes
    if (Array.isArray(b.scenes)) {
      for (const patch of b.scenes) {
        const s = project.scenes.find((x: any) => x.sid === patch.sid);
        if (!s) continue;
        const visual =
          (typeof patch.prompt === "string" && patch.prompt !== s.prompt) ||
          (typeof patch.camera === "string" && patch.camera !== s.camera) ||
          (patch.duration !== undefined && clampSecs(patch.duration) !== s.duration);
        if (typeof patch.title === "string") s.title = patch.title.slice(0, 120);
        if (typeof patch.narration === "string") s.narration = patch.narration.slice(0, 600);
        if (typeof patch.prompt === "string") s.prompt = patch.prompt.slice(0, 800);
        if (typeof patch.camera === "string") s.camera = patch.camera.slice(0, 200);
        if (patch.duration !== undefined) s.duration = clampSecs(patch.duration);
        // a visual change means the existing clip no longer matches
        if (visual && s.status === "done") s.status = "pending";
      }
    }

    if (b.addScene && project.scenes.length < 8) {
      project.scenes.push({
        sid: newSceneId(),
        index: project.scenes.length,
        title: String(b.addScene.title || `${project.scenes.length + 1}. New scene`).slice(0, 120),
        narration: String(b.addScene.narration || "").slice(0, 600),
        prompt: String(b.addScene.prompt || project.brief).slice(0, 800),
        camera: String(b.addScene.camera || "slow push-in").slice(0, 200),
        duration: clampSecs(b.addScene.duration),
        status: "pending",
      });
    }
    if (typeof b.removeSid === "string" && project.scenes.length > 1) {
      project.scenes = project.scenes.filter((x: any) => x.sid !== b.removeSid);
    }
    if (Array.isArray(b.order)) {
      const byId = new Map(project.scenes.map((x: any) => [x.sid, x]));
      const next = b.order.map((sid: string) => byId.get(sid)).filter(Boolean);
      if (next.length === project.scenes.length) project.scenes = next as any;
    }
    project.scenes.forEach((s: any, i: number) => {
      s.index = i;
    });

    await project.save();
    return NextResponse.json({ project: serializeProject(project) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = await getOwnedProject(id, true);
    if (project.status === "rendering" || project.status === "assembling") {
      throw new JobError("Wait for the current render to finish.", 409, "busy");
    }
    await Project.deleteOne({ _id: id });
    const dir = projectDir(id);
    if (path.basename(dir) === id) fs.rmSync(dir, { recursive: true, force: true });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
