/* eslint-disable @typescript-eslint/no-explicit-any */
import { synthesizeSpeech } from "./voice";
import { generateMusic } from "./music";
import fs from "fs";
import crypto from "crypto";
import { connectDB } from "./db";
import { Project } from "@/models/Project";
import { User } from "@/models/User";
import { GenerationJob } from "@/models/GenerationJob";
import { projectDir, projectFile, fileSize } from "./storage";
import {
  makeMockClip, makeMusic, downloadTo, qcClip, qcFinal, assemble, buildNarrationTrack,
  dimsFor, probe, MediaError, type QcReport,
} from "./media";
import { generateVideo, mockFault } from "./leonardo";
import { getKey } from "./keys";
import {
  routeModels, estimateCredits, creditsFor, qualityFactor, runRouted, attemptsOf, ProviderError, type ModelLean,
} from "./providers";
import { startJob, finishJob, failJob, heartbeat, assertCanStart, recoverStaleJobs, JobError } from "./jobs";
import { getSetting } from "./settings";
import { logAgent, step } from "./agents";

const POOL = Math.max(1, Number(process.env.PIPELINE_CONCURRENCY || 2));
const sid = () => crypto.randomBytes(4).toString("hex");

export const newSceneId = sid;

/* ---------------------------- small helpers ---------------------------- */

async function setProject(id: string, patch: Record<string, unknown>) {
  await Project.updateOne({ _id: id }, { $set: patch });
}

async function setScene(id: string, sceneId: string, patch: Record<string, unknown>) {
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) set[`scenes.$[s].${k}`] = v;
  await Project.updateOne({ _id: id }, { $set: set }, { arrayFilters: [{ "s.sid": sceneId }] });
}

async function progress(id: string, stepText: string) {
  await setProject(id, { step: stepText, progressAt: new Date() });
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(
    Array.from({ length: Math.min(n, q.length) }, async () => {
      while (q.length) await fn(q.shift() as T);
    })
  );
}

const cleanTitle = (t: string) => t.replace(/^\d+\.\s*/, "");

function totalSeconds(project: any) {
  return project.scenes.reduce((s: number, x: any) => s + x.duration, 0);
}

function musicFileName(project: any) {
  return `music_${project.tone}_${Math.round(totalSeconds(project))}.m4a`;
}

function voiceFileName(project: any) {
  const h = crypto
    .createHash("sha1")
    .update(project.scenes.map((s: any) => `${s.duration}|${s.narration}`).join("§"))
    .digest("hex")
    .slice(0, 10);
  return `voice_${h}.m4a`;
}

/* ------------------------------ estimate ------------------------------ */

/** Billable video seconds for a scene at the project's quality. */
function sceneUnits(project: any, seconds: number) {
  return seconds * qualityFactor("video", project.quality || "720p");
}

export async function estimateProject(project: any, plan: string, indexes?: number[]) {
  const todo = project.scenes.filter((s: any) =>
    indexes ? indexes.includes(s.index) : s.status !== "done"
  );
  const videoModels = await routeModels({ task: "video", plan });
  const perScene = todo.map((s: any) => ({
    index: s.index,
    seconds: s.duration,
    credits: estimateCredits(videoModels, sceneUnits(project, s.duration)),
  }));
  const secs = totalSeconds(project);

  let music = 0;
  let musicModel = "";
  if (project.music) {
    const mm = await routeModels({ task: "music", plan, planFallback: true });
    musicModel = mm[0].name;
    const exists = fs.existsSync(projectFile(String(project._id), musicFileName(project)));
    music = exists ? 0 : estimateCredits(mm, secs);
  }
  let voice = 0;
  let voiceModel = "";
  if (project.voice) {
    const vm = await routeModels({ task: "voice", plan, planFallback: true });
    voiceModel = vm[0].name;
    const exists = fs.existsSync(projectFile(String(project._id), voiceFileName(project)));
    voice = exists ? 0 : estimateCredits(vm, secs);
  }

  const scenesTotal = perScene.reduce((s: number, x: any) => s + x.credits, 0);
  const total = scenesTotal + music + voice;
  const threshold = await getSetting("APPROVAL_THRESHOLD");
  return {
    perScene,
    scenes: scenesTotal,
    music,
    voice,
    total,
    threshold,
    requiresConfirm: total > threshold,
    models: { video: videoModels[0].name, music: musicModel, voice: voiceModel },
    demo: videoModels[0].provider === "mock",
  };
}

/* ------------------------------ scene clip ------------------------------ */

class QcFailure extends Error {
  report: QcReport;
  constructor(report: QcReport) {
    const bad = report.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`);
    super(`Quality check failed — ${bad.join("; ")}`);
    this.report = report;
  }
}

async function produceClip(project: any, scene: any, version: number, m: ModelLean, file: string) {
  const [w, h] = dimsFor(project.aspectRatio, project.quality);
  if (m.provider === "mock") {
    mockFault(scene.prompt);
    await makeMockClip(file, {
      duration: scene.duration,
      width: w,
      height: h,
      title: cleanTitle(scene.title),
      label: `Scene ${scene.index + 1} · demo engine`,
      seed: `${project._id}-${scene.sid}-${version}`,
    });
    return { providerJobId: `mock-${scene.sid}-${version}`, mock: true };
  }
  const apiKey = await getKey("LEONARDO_API_KEY");
  const r = await generateVideo({
    prompt: scene.prompt,
    duration: scene.duration,
    aspectRatio: project.aspectRatio,
    quality: project.quality || "720p",
    apiKey,
  });
  const url = r.outputs[0];
  if (!url) throw new ProviderError("The provider returned no video.", false);
  await downloadTo(url, file);
  return { providerJobId: r.providerJobId, mock: false };
}

/** Generate (or regenerate) one scene: reserve → provider → QC → settle/refund. */
async function generateScene(projectId: string, userId: string, plan: string, sceneId: string) {
  const project: any = await Project.findById(projectId).lean();
  const scene = project.scenes.find((s: any) => s.sid === sceneId);
  if (!scene) return;
  const version = (scene.version || 0) + 1;
  const base = { userId, projectId, role: "scene_generator" };

  await setScene(projectId, sceneId, { status: "generating", error: "" });

  let models: ModelLean[];
  let job: any;
  try {
    models = await step({ userId, projectId, role: "model_router", action: `route scene ${scene.index + 1}` }, () =>
      routeModels({ task: "video", plan })
    , (r) => r.map((x) => x.key).join(" → "));
    const estimate = estimateCredits(models, sceneUnits(project, scene.duration));
    const started = await startJob({
      userId,
      task: "scene_video",
      estimate,
      provider: models[0].provider,
      modelKey: models[0].key,
      projectId,
      sceneIndex: scene.index,
      guard: "balance",
      // one key per attempt: a failed (and refunded) attempt must not block a
      // retry. Double-starts are prevented by the project render lock.
      idempotencyKey: `${projectId}:${sceneId}:v${version}:${Date.now().toString(36)}`,
      meta: { sid: sceneId, version },
    });
    job = started.job;
    if (started.duplicate) throw new JobError("This scene is already being generated.", 409, "duplicate");
    await logAgent({ ...base, jobId: String(job._id), role: "credit_controller", action: "reserve", detail: `${estimate} credits` });
  } catch (e) {
    await setScene(projectId, sceneId, { status: "failed", error: (e as Error).message });
    return;
  }

  const jobId = String(job._id);
  const file = `scene_${sceneId}_v${version}.mp4`;
  const full = projectFile(projectId, file);
  const [w, h] = dimsFor(project.aspectRatio, project.quality);
  const hb = setInterval(() => void heartbeat(jobId), 15_000);

  try {
    const routed = await step(
      { ...base, jobId, action: `scene ${scene.index + 1} v${version}` },
      () =>
        runRouted({
          models,
          maxAttempts: job.maxAttempts,
          timeoutMs: 280_000,
          beat: () => heartbeat(jobId),
          run: (m) => produceClip(project, scene, version, m, full),
        }),
      (r) => `${r.model.key}, ${r.attempts} attempt(s)`
    );

    const qc = await step(
      { userId, projectId, jobId, role: "quality_inspector", action: `qc scene ${scene.index + 1}` },
      () => qcClip(full, { duration: scene.duration, width: w, height: h }),
      (r) => `score ${r.score}${r.passed ? "" : " FAILED"}`
    );
    if (!qc.passed) throw new QcFailure(qc);

    const fin = await finishJob(jobId, {
      actualCredits: creditsFor(routed.model, sceneUnits(project, scene.duration)),
      providerJobId: routed.result.providerJobId,
      attempts: routed.attempts,
      latencyMs: routed.latencyMs,
      modelKey: routed.model.key,
      provider: routed.model.provider,
      fallbackFrom: routed.fallbackFrom,
    });

    await Project.updateOne(
      { _id: projectId },
      {
        $set: {
          "scenes.$[s].status": "done",
          "scenes.$[s].version": version,
          "scenes.$[s].clipFile": file,
          "scenes.$[s].model": routed.model.name,
          "scenes.$[s].mock": routed.result.mock,
          "scenes.$[s].qc": qc,
          "scenes.$[s].error": "",
          "scenes.$[s].jobId": jobId,
          "scenes.$[s].creditsUsed": fin.actualCredits,
        },
        $push: {
          "scenes.$[s].versions": {
            version,
            clipFile: file,
            model: routed.model.name,
            mock: routed.result.mock,
            qcScore: qc.score,
            prompt: scene.prompt,
            createdAt: new Date(),
          },
        },
      },
      { arrayFilters: [{ "s.sid": sceneId }] }
    );
    await logAgent({ ...base, jobId, role: "credit_controller", action: "settle", detail: `${fin.actualCredits} credits charged` });
  } catch (e) {
    fs.rmSync(full, { force: true });
    const msg = (e as Error).message || "Scene generation failed";
    const failed = await failJob(jobId, msg, attemptsOf(e));
    await logAgent({
      ...base,
      jobId,
      role: "failure_handler",
      action: "refund",
      status: "error",
      detail: `${failed?.status === "refunded" ? "credits returned" : "no charge"} — ${msg.slice(0, 160)}`,
    });
    await setScene(projectId, sceneId, {
      status: "failed",
      error: msg,
      ...(e instanceof QcFailure ? { qc: e.report } : {}),
      jobId,
    });
  } finally {
    clearInterval(hb);
  }
}

/* ------------------------------- assembly ------------------------------- */

async function ensureMusic(project: any, userId: string, plan: string): Promise<string | undefined> {
  if (!project.music) return undefined;
  const name = musicFileName(project);
  const full = projectFile(String(project._id), name);
  if (fs.existsSync(full) && fileSize(full) > 1000) return full; // reuse — no second charge

  const models = await routeModels({ task: "music", plan, planFallback: true });
  const secs = totalSeconds(project);
  const estimate = estimateCredits(models, secs);
  const { job } = await startJob({
    userId, task: "music", estimate, provider: models[0].provider, modelKey: models[0].key,
    projectId: String(project._id), guard: "balance",
    idempotencyKey: `${project._id}:${name}:${Date.now().toString(36)}`,
  });
  const jobId = String(job._id);
  try {
    const routed = await step(
      { userId, projectId: String(project._id), jobId, role: "music_composer", action: `${models[0].provider === "mock" ? "synth bed" : "AI music"} · ${project.tone}, ${secs}s` },
      () =>
        runRouted({
          models, maxAttempts: job.maxAttempts, timeoutMs: 120_000, beat: () => heartbeat(jobId),
          run: (m) =>
            generateMusic(m, full, {
              seconds: secs,
              mood: project.tone,
              prompt: `${project.tone} instrumental background music, no vocals, for a short video titled "${String(project.title || "").slice(0, 80)}"`,
            }),
        })
    );
    await finishJob(jobId, {
      actualCredits: creditsFor(routed.model, secs), attempts: routed.attempts,
      latencyMs: routed.latencyMs, modelKey: routed.model.key, provider: routed.model.provider,
    });
    return full;
  } catch (e) {
    fs.rmSync(full, { force: true });
    await failJob(jobId, (e as Error).message, attemptsOf(e));
    // The AI music call failed (and was refunded). The video should still get a
    // background bed, so fall back to the free built-in synthesized one.
    if (models[0].provider !== "mock") {
      try {
        await makeMusic(full, { duration: secs, mood: project.tone });
        await logAgent({
          userId, projectId: String(project._id), role: "music_composer", action: "fallback to synth bed",
          status: "skipped", detail: `AI music failed: ${(e as Error).message}`,
        });
        return full;
      } catch {
        fs.rmSync(full, { force: true });
      }
    }
    return undefined; // the video can still ship without a music bed
  }
}

async function ensureVoice(project: any, userId: string, plan: string): Promise<string | undefined> {
  if (!project.voice) return undefined;
  const pid = String(project._id);
  const models = await routeModels({ task: "voice", plan, planFallback: true });
  const real = models.find((m) => m.provider === "elevenlabs");
  if (!real) {
    await logAgent({ userId, projectId: pid, role: "voice_narrator", action: "narration", status: "skipped", detail: "No voice provider configured — captions only" });
    return undefined;
  }
  const name = voiceFileName(project);
  const full = projectFile(pid, name);
  if (fs.existsSync(full) && fileSize(full) > 1000) return full;

  const secs = totalSeconds(project);
  const estimate = estimateCredits([real], secs);
  const { job } = await startJob({
    userId, task: "voice", estimate, provider: real.provider, modelKey: real.key,
    projectId: pid, guard: "balance", idempotencyKey: `${pid}:${name}:${Date.now().toString(36)}`,
  });
  const jobId = String(job._id);
  const parts: string[] = [];
  try {
    const key = await getKey("ELEVENLABS_API_KEY");
    const voiceId = (await getKey("ELEVENLABS_VOICE_ID")) || "21m00Tcm4TlvDq8ikWAM";
    const routed = await step(
      { userId, projectId: pid, jobId, role: "voice_narrator", action: `${project.scenes.length} narration clips` },
      () =>
        runRouted({
          models: [real], maxAttempts: job.maxAttempts, timeoutMs: 120_000, beat: () => heartbeat(jobId),
          run: async () => {
            parts.length = 0;
            for (const s of project.scenes) {
              const p = projectFile(pid, `voice_${s.sid}.mp3`);
              await synthesizeSpeech(s.narration, p, key, voiceId);
              parts.push(p);
            }
            await buildNarrationTrack(parts, project.scenes.map((s: any) => s.duration), full);
          },
        })
    );
    await finishJob(jobId, {
      actualCredits: creditsFor(real, secs), attempts: routed.attempts, latencyMs: routed.latencyMs,
      modelKey: real.key, provider: real.provider,
    });
    return full;
  } catch (e) {
    fs.rmSync(full, { force: true });
    await failJob(jobId, (e as Error).message, attemptsOf(e));
    return undefined;
  } finally {
    parts.forEach((p) => fs.rmSync(p, { force: true }));
  }
}

export async function assembleProject(projectId: string, userId: string, plan: string) {
  const project: any = await Project.findById(projectId).lean();
  if (!project) return;
  const pid = String(project._id);

  if (project.scenes.some((s: any) => s.status !== "done" || !s.clipFile)) {
    await setProject(pid, { status: "failed", error: "Some scenes are not ready yet.", step: "" });
    return;
  }

  await setProject(pid, { status: "assembling", step: "Preparing audio", progressAt: new Date() });
  const version = (project.final?.version || 0) + 1;
  const [w, h] = dimsFor(project.aspectRatio, project.quality);
  const secs = totalSeconds(project);
  const out = projectFile(pid, `final_v${version}.mp4`);
  const srt = projectFile(pid, `captions_v${version}.srt`);

  const { job } = await startJob({
    userId, task: "assemble", estimate: 0, projectId: pid, guard: "none",
    provider: "ffmpeg", modelKey: "ffmpeg", idempotencyKey: `${pid}:assemble:v${version}:${Date.now().toString(36)}`,
  });
  const jobId = String(job._id);
  const hb = setInterval(() => void heartbeat(jobId), 15_000);

  try {
    // Audio is optional: if it can't be made (no credits, provider down) the
    // video still ships, and the skip is logged.
    const optional = (role: string) => async (e: unknown) => {
      await logAgent({ userId, projectId: pid, jobId, role, action: "skipped", status: "skipped", detail: (e as Error).message });
      return undefined;
    };
    const musicFile = await ensureMusic(project, userId, plan).catch(optional("music_composer"));
    const voiceFile = await ensureVoice(project, userId, plan).catch(optional("voice_narrator"));

    const result = await step(
      { userId, projectId: pid, jobId, role: "video_assembler", action: `final v${version}` },
      () =>
        assemble({
          scenes: project.scenes.map((s: any) => ({
            file: projectFile(pid, s.clipFile),
            duration: s.duration,
            caption: project.captions ? s.narration : "",
          })),
          workDir: projectDir(pid),
          out,
          width: w,
          height: h,
          musicFile,
          voiceFile,
          burnCaptions: project.captions,
          srtFile: srt,
          fps: project.fps,
          onStep: (t) => progress(pid, t),
        }),
      (r) => `${r.duration}s, captions ${r.captions}`
    );
    await logAgent({ userId, projectId: pid, jobId, role: "subtitle_editor", action: "captions", detail: result.captions });

    await progress(pid, "Running final quality check");
    const qc = await step(
      { userId, projectId: pid, jobId, role: "quality_inspector", action: "final QC" },
      () => qcFinal(out, { duration: secs, width: w, height: h, audio: result.hasAudio }),
      (r) => `score ${r.score}${r.passed ? "" : " FAILED"}`
    );
    if (!qc.passed) throw new MediaError("The final video failed its quality check.");

    await finishJob(jobId, { actualCredits: 0, attempts: 1 });
    const info = await probe(out);
    await Project.updateOne(
      { _id: pid },
      {
        $set: {
          status: "ready",
          step: "",
          error: "",
          "final.version": version,
          "final.file": `final_v${version}.mp4`,
          "final.srtFile": fs.existsSync(srt) ? `captions_v${version}.srt` : "",
          "final.duration": info.duration,
          "final.size": fileSize(out),
          "final.captions": result.captions,
          "final.hasAudio": result.hasAudio,
          "final.mock": project.scenes.some((s: any) => s.mock),
          "final.qc": qc,
          "final.builtAt": new Date(),
        },
        $push: { "final.history": { version, file: `final_v${version}.mp4`, builtAt: new Date() } },
      }
    );
  } catch (e) {
    fs.rmSync(out, { force: true });
    await failJob(jobId, (e as Error).message);
    await setProject(pid, { status: "failed", step: "", error: `Assembly failed: ${(e as Error).message}` });
  } finally {
    clearInterval(hb);
  }
}

/* ----------------------------- render driver ----------------------------- */

async function runRender(projectId: string, userId: string, plan: string, sceneIds: string[]) {
  try {
    let done = 0;
    await pool(sceneIds, POOL, async (id) => {
      await progress(projectId, `Generating scenes (${done + 1}/${sceneIds.length})`);
      await generateScene(projectId, userId, plan, id);
      done++;
      await progress(projectId, `Generated ${done}/${sceneIds.length} scenes`);
    });

    const project: any = await Project.findById(projectId).lean();
    const failed = project.scenes.filter((s: any) => s.status === "failed");
    if (failed.length) {
      await setProject(projectId, {
        status: "failed",
        step: "",
        error: `${failed.length} scene(s) failed — your credits for them were returned. Edit or regenerate those scenes.`,
      });
      return;
    }
    // Only a complete storyboard can be assembled. If the user generated just
    // some scenes, stop here — that is a normal state, not a failure.
    if (project.scenes.some((s: any) => s.status !== "done")) {
      await setProject(projectId, {
        status: project.final?.file ? "ready" : "draft",
        step: "",
        error: "",
      });
      return;
    }
    await assembleProject(projectId, userId, plan);
  } catch (e) {
    await setProject(projectId, { status: "failed", step: "", error: (e as Error).message });
  }
}

/** Validate, lock and start a render in the background. Returns immediately. */
export async function startRender(opts: {
  projectId: string;
  userId: string;
  sceneIndexes?: number[]; // explicit scenes (regeneration); default = everything not done
  confirm?: boolean;
}) {
  await connectDB();
  await recoverStaleJobs();
  const project: any = await Project.findOne({ _id: opts.projectId, user: opts.userId });
  if (!project) throw new JobError("Project not found.", 404, "not_found");
  await recoverProject(project);
  const fresh: any = await Project.findById(opts.projectId).lean();
  if (fresh.status === "rendering" || fresh.status === "assembling") {
    throw new JobError("This project is already rendering.", 409, "already_rendering");
  }
  if (!fresh.scenes.length) throw new JobError("Add at least one scene first.", 400, "no_scenes");

  const user = await User.findById(opts.userId);
  if (!user) throw new JobError("Please sign in again.", 401, "unauthenticated");

  const todo = fresh.scenes.filter((s: any) =>
    opts.sceneIndexes ? opts.sceneIndexes.includes(s.index) : s.status !== "done"
  );
  const needsAssemblyOnly = todo.length === 0;

  const estimate = await estimateProject(fresh, user.plan, opts.sceneIndexes);
  if (estimate.requiresConfirm && !opts.confirm) {
    throw new JobError(
      `This render costs about ${estimate.total} credits. Please confirm to continue.`,
      409,
      "confirm_required"
    );
  }
  await assertCanStart(opts.userId, estimate.total);

  const locked = await Project.findOneAndUpdate(
    { _id: opts.projectId, status: { $nin: ["rendering", "assembling"] } },
    { $set: { status: "rendering", step: "Queued", progressAt: new Date(), error: "" } },
    { new: true }
  );
  if (!locked) throw new JobError("This project is already rendering.", 409, "already_rendering");

  const ids = todo.map((s: any) => s.sid);
  if (ids.length) {
    await Project.updateOne(
      { _id: opts.projectId },
      { $set: { "scenes.$[s].status": "pending" } },
      { arrayFilters: [{ "s.sid": { $in: ids } }] }
    );
  }

  void (needsAssemblyOnly
    ? assembleProject(opts.projectId, opts.userId, user.plan)
    : runRender(opts.projectId, opts.userId, user.plan, ids)
  ).catch(() => undefined);

  return { started: true, estimate };
}

/** A project stuck "rendering" after a crash is failed so the user can retry. */
export async function recoverProject(project: any) {
  if (project.status !== "rendering" && project.status !== "assembling") return false;
  const timeout = (await getSetting("JOB_TIMEOUT_SEC")) * 1000;
  const last = project.progressAt ? new Date(project.progressAt).getTime() : 0;
  if (Date.now() - last < timeout) return false;
  await recoverStaleJobs();
  await Project.updateOne(
    { _id: project._id },
    {
      $set: {
        status: "failed",
        step: "",
        error: "The render stopped unexpectedly. Credits for unfinished work were returned — try again.",
        "scenes.$[s].status": "failed",
        "scenes.$[s].error": "Interrupted",
      },
    },
    { arrayFilters: [{ "s.status": "generating" }] }
  );
  return true;
}

/** Make an older version of a scene the active one (and rebuild the video). */
export async function useSceneVersion(projectId: string, userId: string, sceneId: string, version: number) {
  const project: any = await Project.findOne({ _id: projectId, user: userId }).lean();
  if (!project) throw new JobError("Project not found.", 404, "not_found");
  const scene = project.scenes.find((s: any) => s.sid === sceneId);
  const v = scene?.versions?.find((x: any) => x.version === version);
  if (!scene || !v) throw new JobError("That version does not exist.", 404, "not_found");
  await setScene(projectId, sceneId, {
    clipFile: v.clipFile,
    model: v.model,
    mock: v.mock,
    prompt: v.prompt || scene.prompt,
    status: "done",
    error: "",
  });
}

export async function jobsForProject(projectId: string) {
  return GenerationJob.find({ project: projectId }).sort({ createdAt: 1 }).lean();
}
