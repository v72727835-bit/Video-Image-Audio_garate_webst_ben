import { connectDB } from "./db";
import { AgentRun } from "@/models/AgentRun";

export type RoleStatus = "operational" | "shared" | "partial" | "not_implemented";

export interface AgentRoleDef {
  key: string;
  name: string;
  group: "production" | "growth";
  service: string; // implementing module
  status: RoleStatus;
  note: string;
}

// The roles this codebase actually implements. Many are combined into shared
// services (one module playing several roles). The official 60-role list from
// the blueprint (45 production + 15 growth) is imported from the admin panel
// and compared against this registry — anything unmatched is "not implemented".
export const AGENT_ROLES: AgentRoleDef[] = [
  { key: "brief_analyst", name: "Brief Analyst", group: "production", service: "lib/planner.ts", status: "shared", note: "Reads the brief and picks a subject, title and tone." },
  { key: "script_writer", name: "Script Writer", group: "production", service: "lib/planner.ts", status: "shared", note: "Rule-based; no language model is called. Fully editable by the user." },
  { key: "storyboard_planner", name: "Storyboard Planner", group: "production", service: "lib/planner.ts", status: "shared", note: "Splits the story into beats / scenes." },
  { key: "shot_designer", name: "Shot & Camera Designer", group: "production", service: "lib/planner.ts", status: "shared", note: "Assigns a shot type and camera move per scene." },
  { key: "prompt_engineer", name: "Visual Prompt Engineer", group: "production", service: "lib/planner.ts", status: "shared", note: "Writes the per-scene visual prompt with tone words." },
  { key: "cost_estimator", name: "Cost Estimator", group: "production", service: "lib/providers.ts", status: "operational", note: "Estimates credits before any job starts." },
  { key: "credit_controller", name: "Credit Controller", group: "production", service: "lib/credits.ts", status: "operational", note: "Reserve → settle → release/refund, idempotent, append-only ledger." },
  { key: "model_router", name: "Model Router", group: "production", service: "lib/providers.ts", status: "operational", note: "Picks the model by task, plan and availability; kill switch + circuit breaker." },
  { key: "scene_generator", name: "Scene Video Generator", group: "production", service: "lib/pipeline.ts", status: "operational", note: "Real Leonardo path is built but not yet proven with a live key; demo engine is proven." },
  { key: "music_composer", name: "Music Composer", group: "production", service: "lib/music.ts", status: "partial", note: "ElevenLabs text-to-music adapter is built but unproven without a key/paid plan; falls back to a synthesized pad." },
  { key: "voice_narrator", name: "Voice Narrator", group: "production", service: "lib/pipeline.ts", status: "partial", note: "ElevenLabs adapter is built but unproven without a key; demo mode uses captions." },
  { key: "subtitle_editor", name: "Subtitle Editor", group: "production", service: "lib/media.ts", status: "operational", note: "Builds an SRT and burns captions in (falls back to a separate .srt)." },
  { key: "video_assembler", name: "Video Assembler", group: "production", service: "lib/media.ts", status: "operational", note: "FFmpeg joins scenes, mixes audio and encodes the final MP4." },
  { key: "quality_inspector", name: "QC Inspector", group: "production", service: "lib/media.ts", status: "operational", note: "Objective checks only: decodable, duration, resolution, black frames, size, audio." },
  { key: "regeneration_manager", name: "Selective Regeneration", group: "production", service: "lib/pipeline.ts", status: "operational", note: "Re-renders chosen scenes, keeps every earlier version." },
  { key: "failure_handler", name: "Failure & Refund Handler", group: "production", service: "lib/jobs.ts", status: "operational", note: "Bounded retries, fail-over, no retry after timeout, automatic refund." },
  { key: "delivery_exporter", name: "Delivery & Export", group: "production", service: "api/projects/[id]/files", status: "operational", note: "Authenticated MP4 / SRT download with range support." },
  { key: "approval_gate", name: "Approval Gate", group: "production", service: "api/projects/[id]/publish", status: "operational", note: "Public sharing needs admin approval; costly renders need confirmation." },
  { key: "audit_logger", name: "Audit Logger", group: "production", service: "lib/activity.ts", status: "operational", note: "Records admin actions, with old → new values for rate changes." },
  { key: "health_monitor", name: "Health Monitor", group: "production", service: "api/health", status: "partial", note: "App-level health only. Server-level monitoring and backups are the host's job." },
];

export function roleByKey(key: string) {
  return AGENT_ROLES.find((r) => r.key === key);
}

export interface LogArgs {
  userId?: string;
  projectId?: string;
  jobId?: string;
  role: string;
  action: string;
  status?: "ok" | "error" | "skipped";
  detail?: string;
  durationMs?: number;
}

/** Record which agent role / service performed a step. Never throws. */
export async function logAgent(a: LogArgs) {
  try {
    await connectDB();
    await AgentRun.create({
      user: a.userId,
      project: a.projectId,
      job: a.jobId,
      role: a.role,
      service: roleByKey(a.role)?.service || "",
      action: a.action,
      status: a.status || "ok",
      detail: (a.detail || "").slice(0, 300),
      durationMs: a.durationMs || 0,
    });
  } catch {
    // logging must never break a render
  }
}

/** Run a step and log it with its duration and outcome. */
export async function step<T>(
  base: Omit<LogArgs, "status" | "durationMs" | "detail">,
  fn: () => Promise<T>,
  detailOf?: (r: T) => string
): Promise<T> {
  const t0 = Date.now();
  try {
    const r = await fn();
    await logAgent({ ...base, status: "ok", durationMs: Date.now() - t0, detail: detailOf ? detailOf(r) : "" });
    return r;
  } catch (e) {
    await logAgent({
      ...base,
      status: "error",
      durationMs: Date.now() - t0,
      detail: (e as Error)?.message || "failed",
    });
    throw e;
  }
}
