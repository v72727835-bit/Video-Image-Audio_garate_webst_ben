import { connectDB } from "./db";
import { Project } from "@/models/Project";
import { planProject, planFromScript, type Tone } from "./planner";
import { newSceneId } from "./pipeline";
import { logAgent } from "./agents";

export interface NewProjectInput {
  brief: string;
  title?: string;
  tone?: string;
  aspectRatio?: string;
  sceneCount?: number;
  sceneSeconds?: number;
  music?: boolean;
  captions?: boolean;
  voice?: boolean;
  /** Use this script verbatim (one scene per paragraph) instead of planning from the brief. */
  script?: string;
  quality?: string;
  fps?: number;
}

/** The one way a project is created: plan the story, store it, and log which
 *  agent roles did the planning. Used by the API and by the self-test. */
export async function createProjectFromBrief(userId: string, b: NewProjectInput) {
  await connectDB();
  const t0 = Date.now();
  const tone: Tone = (["cinematic", "calm", "upbeat", "dramatic"] as const).includes(b.tone as Tone)
    ? (b.tone as Tone)
    : "cinematic";
  const aspectRatio = ["16:9", "9:16", "1:1"].includes(String(b.aspectRatio)) ? String(b.aspectRatio) : "16:9";
  const script = typeof b.script === "string" ? b.script.trim().slice(0, 20000) : "";
  const plan = script.length >= 10
    ? planFromScript(script, { tone, sceneSeconds: b.sceneSeconds })
    : planProject(b.brief, { tone, sceneCount: b.sceneCount, sceneSeconds: b.sceneSeconds });
  const quality = ["480p", "720p", "1080p"].includes(String(b.quality)) ? String(b.quality) : "720p";
  const fps = Number(b.fps) === 30 ? 30 : 24;

  const project = await Project.create({
    user: userId,
    title: String(b.title || "").trim() || plan.title,
    brief: b.brief,
    tone,
    aspectRatio,
    music: b.music !== false,
    captions: b.captions !== false,
    voice: Boolean(b.voice) || script.length >= 10,
    quality,
    fps,
    scenes: plan.scenes.map((s, i) => ({ ...s, sid: newSceneId(), index: i, status: "pending" })),
  });

  const pid = String(project._id);
  const ms = Date.now() - t0;
  for (const [role, detail] of [
    ["brief_analyst", `tone ${tone}`],
    ["script_writer", `${plan.scenes.length} scenes`],
    ["storyboard_planner", `${plan.scenes.length} beats`],
    ["shot_designer", "camera per scene"],
    ["prompt_engineer", "visual prompts"],
  ] as const) {
    await logAgent({ userId, projectId: pid, role, action: "plan", detail, durationMs: ms });
  }
  return project;
}
