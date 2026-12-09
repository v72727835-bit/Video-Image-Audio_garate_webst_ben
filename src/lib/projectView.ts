/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "./db";
import { Project } from "@/models/Project";
import { getSession } from "./auth";
import { buildScript } from "./planner";
import { JobError } from "./jobs";

/** Load a project only if it belongs to the signed-in user. Everything that
 *  touches a project goes through here, which is what isolates workspaces. */
export async function findOwned(id: string, userId: string, lean = false): Promise<any> {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new JobError("Project not found.", 404, "not_found");
  await connectDB();
  const q = Project.findOne({ _id: id, user: userId });
  const project = lean ? await q.lean() : await q;
  if (!project) throw new JobError("Project not found.", 404, "not_found");
  return project;
}

export async function getOwnedProject(id: string, lean = false): Promise<any> {
  const session = await getSession();
  if (!session) throw new JobError("Please sign in.", 401, "unauthenticated");
  return findOwned(id, session.id, lean);
}

export function serializeProject(p: any) {
  const id = String(p._id);
  const file = (name: string) => `/api/projects/${id}/files/${name}`;
  const f = p.final || {};
  return {
    id,
    title: p.title,
    brief: p.brief,
    tone: p.tone,
    aspectRatio: p.aspectRatio,
    quality: p.quality || "720p",
    fps: p.fps || 24,
    music: p.music,
    captions: p.captions,
    voice: p.voice,
    status: p.status,
    step: p.step,
    error: p.error,
    script: buildScript(p.scenes || []),
    scenes: (p.scenes || []).map((s: any) => ({
      sid: s.sid,
      index: s.index,
      title: s.title,
      narration: s.narration,
      prompt: s.prompt,
      camera: s.camera,
      duration: s.duration,
      status: s.status,
      version: s.version,
      error: s.error,
      model: s.model,
      mock: s.mock,
      qc: s.qc || null,
      creditsUsed: s.creditsUsed,
      clipUrl: s.clipFile ? file(s.clipFile) : null,
      versions: (s.versions || []).map((v: any) => ({
        version: v.version,
        model: v.model,
        mock: v.mock,
        qcScore: v.qcScore,
        clipUrl: file(v.clipFile),
        active: v.clipFile === s.clipFile,
        createdAt: v.createdAt,
      })),
    })),
    final: f.file
      ? {
          version: f.version,
          url: file(f.file),
          srtUrl: f.srtFile ? file(f.srtFile) : null,
          duration: f.duration,
          size: f.size,
          captions: f.captions,
          hasAudio: f.hasAudio,
          mock: f.mock,
          qc: f.qc || null,
          builtAt: f.builtAt,
          history: (f.history || []).map((h: any) => ({ version: h.version, url: file(h.file), builtAt: h.builtAt })),
        }
      : null,
    publish: {
      status: p.publish?.status || "none",
      note: p.publish?.note || "",
      shareUrl: p.publish?.status === "approved" && p.publish?.token ? `/share/${p.publish.token}` : null,
    },
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}
