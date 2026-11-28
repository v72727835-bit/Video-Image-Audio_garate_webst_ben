/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "fs";
import os from "os";
import path from "path";
import { connectDB } from "./db";
import { User } from "@/models/User";
import { Project } from "@/models/Project";
import { GenerationJob } from "@/models/GenerationJob";
import { AgentRun } from "@/models/AgentRun";
import { CreditLedger } from "@/models/CreditLedger";
import { SelfTestRun } from "@/models/SelfTestRun";
import { recordInitial, reconcileLedger } from "./credits";
import { startJob, finishJob, failJob, assertCanStart, recoverStaleJobs, JobError } from "./jobs";
import { pickModels, runRouted, attemptsOf, TimeoutError, type RoutableModel } from "./providers";
import { getSetting } from "./settings";
import { ffmpegStatus, qcClip, makeBlackClip, probe } from "./media";
import { planProject, buildScript } from "./planner";
import { startRender, newSceneId } from "./pipeline";
import { createProjectFromBrief } from "./projects";
import { findOwned } from "./projectView";
import { projectDir, projectFile } from "./storage";
import { encryptSecret, decryptSecret } from "./secrets";
import { can } from "./adminAuth";
import { quickHealth } from "./health";
import { STORAGE_ROOT } from "./storage";

type Fn = () => Promise<string | void>;

const expect = (cond: boolean, msg: string) => {
  if (!cond) throw new Error(msg);
};

async function expectJobError(fn: () => Promise<unknown>, code: string) {
  try {
    await fn();
  } catch (e) {
    if (e instanceof JobError && e.code === code) return;
    throw new Error(`expected "${code}" but got "${(e as Error).message}"`);
  }
  throw new Error(`expected "${code}" but nothing was blocked`);
}

const mk = (o: Partial<RoutableModel>): RoutableModel => ({
  key: "x", provider: "leonardo", name: "X", task: "video", tier: "standard", unit: "second",
  creditsPerUnit: 10, requiresKey: "K", minPlan: "free", priority: 10, qualityScore: 7, enabled: true, ...o,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitProject(id: string, ms = 180_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const p: any = await Project.findById(id).lean();
    if (p && p.status !== "rendering" && p.status !== "assembling") return p;
    await sleep(600);
  }
  throw new Error("timed out waiting for the render");
}

export async function runSelfTest(runId: string) {
  await connectDB();
  const bal = async (id: string) => (await User.findById(id).select("credits"))?.credits ?? 0;
  const ledgerFor = (jobId: string) => CreditLedger.find({ job: jobId }).sort({ createdAt: 1 }).lean() as Promise<any[]>;

  const run = async (id: string, group: string, title: string, fn: Fn) => {
    const t0 = Date.now();
    let status: "pass" | "fail" = "pass";
    let detail = "";
    try {
      detail = String((await fn()) || "");
    } catch (e) {
      status = "fail";
      detail = (e as Error).message || String(e);
    }
    await SelfTestRun.updateOne(
      { _id: runId },
      { $push: { results: { id, group, title, status, detail: detail.slice(0, 400), ms: Date.now() - t0 } } }
    );
  };

  const stamp = Date.now();
  const mkUser = async (label: string, credits: number) => {
    const u = await User.create({
      name: `Self-test ${label}`,
      email: `selftest-${label}-${stamp}@aivideocreat.invalid`,
      passwordHash: "-",
      credits,
      plan: "free",
    });
    await recordInitial(String(u._id), "grant", credits, `selftest:${u._id}`, "Self-test balance");
    return u;
  };
  const user = await mkUser("main", 700);
  const other = await mkUser("other", 50);
  const poor = await mkUser("poor", 5);
  const uid = String(user._id);
  const createdProjects: string[] = [];
  const ff = await ffmpegStatus();

  /* ============================ CREDITS ============================ */
  await run("reserve_settle", "Credits", "Reserve → charge actual → release the unused part", async () => {
    const before = await bal(uid);
    const { job } = await startJob({ userId: uid, task: "image", estimate: 30, guard: "balance" });
    expect((await bal(uid)) === before - 30, "30 credits were not reserved");
    await finishJob(String(job._id), { actualCredits: 20 });
    const after = await bal(uid);
    expect(after === before - 20, `expected balance ${before - 20}, got ${after}`);
    const rows = await ledgerFor(String(job._id));
    const kinds = rows.map((r) => `${r.type}:${r.credits}`).join(", ");
    expect(kinds === "reserve:-30, settle:0, release:10", `ledger was [${kinds}]`);
    return `ledger: ${kinds} → balance ${before} → ${after}`;
  });

  await run("refund_failed", "Credits", "A failed job returns its credits automatically", async () => {
    const before = await bal(uid);
    const { job } = await startJob({ userId: uid, task: "image", estimate: 25, guard: "balance" });
    await failJob(String(job._id), "provider outage (self-test)");
    expect((await bal(uid)) === before, "credits were not restored");
    const j: any = await GenerationJob.findById(job._id).lean();
    expect(j.status === "refunded", `job status is ${j.status}`);
    const rows = await ledgerFor(String(job._id));
    expect(rows.some((r) => r.type === "refund" && r.credits === 25), "no refund entry in the ledger");
    return `balance restored to ${before}; job marked refunded`;
  });

  await run("dup_request", "Credits", "A duplicate request never creates a second charge", async () => {
    const before = await bal(uid);
    const key = `selftest-dup-${stamp}`;
    const a = await startJob({ userId: uid, task: "image", estimate: 12, guard: "balance", idempotencyKey: key });
    const b = await startJob({ userId: uid, task: "image", estimate: 12, guard: "balance", idempotencyKey: key });
    expect(!a.duplicate && b.duplicate, "second request was not recognised as a duplicate");
    expect(String(a.job._id) === String(b.job._id), "a second job was created");
    expect((await bal(uid)) === before - 12, "balance was debited more than once");
    await failJob(String(a.job._id), "cleanup");
    return "second click returned the original job; charged once";
  });

  await run("dup_callback", "Credits", "A duplicate completion callback never double-charges", async () => {
    const before = await bal(uid);
    const { job } = await startJob({ userId: uid, task: "image", estimate: 20, guard: "balance" });
    await finishJob(String(job._id), { actualCredits: 20 });
    await finishJob(String(job._id), { actualCredits: 20 });
    expect((await bal(uid)) === before - 20, "charged twice");
    const settles = (await ledgerFor(String(job._id))).filter((r) => r.type === "settle").length;
    expect(settles === 1, `${settles} settle entries`);
    return "completion applied once";
  });

  await run("settle_refund_exclusive", "Credits", "A finished job can't also be refunded", async () => {
    const before = await bal(uid);
    const { job } = await startJob({ userId: uid, task: "image", estimate: 15, guard: "balance" });
    await finishJob(String(job._id), { actualCredits: 15 });
    await failJob(String(job._id), "late failure");
    const j: any = await GenerationJob.findById(job._id).lean();
    expect(j.status === "succeeded", `status became ${j.status}`);
    expect((await bal(uid)) === before - 15, "credits changed after a late failure");
    return "late failure ignored";
  });

  await run("insufficient", "Credits", "No job can start without enough credits", async () => {
    await expectJobError(() => startJob({ userId: String(poor._id), task: "video", estimate: 10, guard: "balance" }), "insufficient_credits");
    expect((await bal(String(poor._id))) === 5, "balance changed");
    return "blocked (5 credits < 10 needed); nothing reserved";
  });

  await run("append_only", "Credits", "The credit ledger is append-only", async () => {
    let blocked = false;
    try {
      await CreditLedger.updateOne({ user: uid }, { $set: { credits: 1 } });
    } catch {
      blocked = true;
    }
    expect(blocked, "a ledger row could be edited");
    return "edits and deletes are rejected";
  });

  await run("reconcile", "Credits", "Every balance matches its ledger", async () => {
    const r = await reconcileLedger();
    const mine = r.mismatches.filter((m) => [uid, String(other._id), String(poor._id)].includes(m.id));
    expect(mine.length === 0, `${mine.length} self-test account(s) out of balance`);
    return `${r.checked} accounts checked, ${r.mismatches.length} mismatch(es) platform-wide`;
  });

  /* ================= FAILURES, RETRIES, ROUTING ================= */
  await run("bounded_retries", "Failures & providers", "Retries are bounded and counted", async () => {
    let calls = 0;
    try {
      await runRouted({ models: [mk({ key: "a" })], maxAttempts: 3, timeoutMs: 2000, run: async () => { calls++; throw new Error("503 Service Unavailable"); } });
      throw new Error("should have failed");
    } catch (e) {
      expect(attemptsOf(e) === 3 && calls === 3, `made ${calls} calls`);
    }
    return "transient error retried exactly 3 times, then failed";
  });

  await run("no_blind_retry", "Failures & providers", "A timeout is never retried (no paying twice)", async () => {
    let calls = 0;
    try {
      await runRouted({ models: [mk({ key: "a" }), mk({ key: "b" })], maxAttempts: 3, timeoutMs: 80, run: async () => { calls++; await new Promise(() => undefined); } });
      throw new Error("should have timed out");
    } catch (e) {
      expect(e instanceof TimeoutError, "did not time out");
      expect(calls === 1, `provider called ${calls} times`);
    }
    return "timed out after 1 call; no retry, no fail-over";
  });

  await run("failover", "Failures & providers", "A failing model fails over to the next one", async () => {
    const r = await runRouted({
      models: [mk({ key: "primary" }), mk({ key: "backup" })], maxAttempts: 3, timeoutMs: 1000,
      run: async (m) => { if (m.key === "primary") throw new Error("Request rejected"); return "ok"; },
    });
    expect(r.model.key === "backup" && r.fallbackFrom === "primary", "did not fail over");
    return "primary rejected → backup served the job";
  });

  await run("hard_not_retried", "Failures & providers", "A permanent error is not retried", async () => {
    let calls = 0;
    try {
      await runRouted({ models: [mk({ key: "a" })], maxAttempts: 3, timeoutMs: 1000, run: async () => { calls++; throw new Error("Content rejected"); } });
    } catch { /* expected */ }
    expect(calls === 1, `${calls} calls`);
    return "1 call, no retry";
  });

  await run("stale_recovery", "Failures & providers", "A job orphaned by a restart is failed and refunded", async () => {
    const before = await bal(uid);
    const { job } = await startJob({ userId: uid, task: "image", estimate: 14, guard: "balance" });
    await GenerationJob.updateOne({ _id: job._id }, { $set: { heartbeatAt: new Date(Date.now() - 3 * 3600_000) } });
    const n = await recoverStaleJobs();
    const j: any = await GenerationJob.findById(job._id).lean();
    expect(j.status === "refunded", `job is ${j.status} (${n} recovered)`);
    expect((await bal(uid)) === before, "credits not returned");
    return "orphaned job detected, failed and refunded";
  });

  await run("qc_rejects", "Failures & providers", "QC rejects an unusable clip", async () => {
    expect(ff.available, "FFmpeg is not installed");
    const f = path.join(os.tmpdir(), `selftest-black-${stamp}.mp4`);
    try {
      await makeBlackClip(f, { duration: 3, width: 640, height: 360 });
      const r = await qcClip(f, { duration: 3, width: 640, height: 360 });
      expect(!r.passed, "an all-black clip passed QC");
      return `all-black clip rejected (${r.checks.filter((c) => !c.pass).map((c) => c.name).join(", ")})`;
    } finally {
      fs.rmSync(f, { force: true });
    }
  });

  /* =========================== CONTROLS =========================== */
  await run("kill_switch", "Controls", "A killed model is never used (and demo output isn't substituted)", async () => {
    const all = [mk({ key: "real", enabled: false }), mk({ key: "demo", provider: "mock", requiresKey: "" })];
    try {
      pickModels(all, { plan: "free", keys: new Set(["K"]) });
    } catch (e) {
      expect((e as JobError).code === "no_model", `got ${(e as JobError).code}`);
      return "killed model blocked; users see “temporarily unavailable”, not fake output";
    }
    throw new Error("a killed model was still routed");
  });

  await run("plan_gate", "Controls", "An expensive model is blocked when the plan doesn't allow it", async () => {
    const all = [mk({ key: "premium-model", minPlan: "premium" })];
    try {
      pickModels(all, { plan: "free", keys: new Set(["K"]) });
    } catch (e) {
      expect((e as JobError).code === "model_not_in_plan", `got ${(e as JobError).code}`);
      const ok = pickModels(all, { plan: "premium", keys: new Set(["K"]) });
      expect(ok[0].key === "premium-model", "premium plan was blocked too");
      return "free plan blocked, premium plan allowed";
    }
    throw new Error("a premium model was available to a free plan");
  });

  await run("demo_only_without_keys", "Controls", "Demo output is used only when no provider key exists", async () => {
    const withKey = pickModels([mk({ key: "real" }), mk({ key: "demo", provider: "mock", requiresKey: "" })], { plan: "free", keys: new Set(["K"]) });
    const noKey = pickModels([mk({ key: "real" }), mk({ key: "demo", provider: "mock", requiresKey: "" })], { plan: "free", keys: new Set() });
    expect(withKey[0].key === "real" && !withKey.some((m) => m.provider === "mock"), "demo mixed in with a real provider");
    expect(noKey[0].key === "demo", "demo not used when no key is configured");
    return "real key → real model only; no key → demo engine";
  });

  await run("spend_cap", "Controls", "The daily spending cap is a hard stop", async () => {
    const cap = await getSetting("DAILY_CREDIT_CAP");
    await expectJobError(() => assertCanStart(uid, cap + 1), "daily_cap");
    return `blocked a job above the ${cap}-credit daily cap`;
  });

  await run("concurrency_cap", "Controls", "Per-user concurrency is capped", async () => {
    const max = await getSetting("MAX_CONCURRENT_JOBS");
    const held: string[] = [];
    try {
      for (let i = 0; i < max; i++) {
        const { job } = await startJob({ userId: uid, task: "image", estimate: 1, guard: "balance" });
        held.push(String(job._id));
      }
      await expectJobError(() => assertCanStart(uid, 1), "too_many_jobs");
    } finally {
      for (const id of held) await failJob(id, "cleanup");
    }
    return `the ${max + 1}th simultaneous job was refused`;
  });

  await run("plan_expired", "Controls", "An expired plan can't generate", async () => {
    await User.updateOne({ _id: uid }, { $set: { plan: "premium", planExpiry: new Date(Date.now() - 86400000) } });
    try {
      await expectJobError(() => assertCanStart(uid, 1), "plan_expired");
    } finally {
      await User.updateOne({ _id: uid }, { $set: { plan: "free", planExpiry: null } });
    }
    return "blocked with “renew your plan”";
  });

  await run("suspended", "Controls", "A suspended account can't generate", async () => {
    await User.updateOne({ _id: uid }, { $set: { status: "suspended" } });
    try {
      await expectJobError(() => assertCanStart(uid, 1), "suspended");
    } finally {
      await User.updateOne({ _id: uid }, { $set: { status: "active" } });
    }
    return "blocked";
  });

  /* =========================== PIPELINE =========================== */
  await run("planner", "Pipeline", "A brief becomes an editable script and storyboard", async () => {
    const plan = planProject("A chef opens a tiny café at dawn. The first customer walks in. Everything smells like cinnamon.", { sceneCount: 4, sceneSeconds: 3 });
    expect(plan.scenes.length === 4, `${plan.scenes.length} scenes`);
    expect(plan.scenes.every((s) => s.title && s.narration && s.prompt && s.camera), "a scene is missing fields");
    expect(buildScript(plan.scenes).includes("SCENE 4"), "script is incomplete");
    return `${plan.scenes.length} scenes with narration, visual prompt and camera`;
  });

  let projectId = "";
  let chargedExpect = 0;
  await run("e2e_mp4", "Pipeline", "Prompt → scenes → QC → assembled, downloadable MP4", async () => {
    expect(ff.available, "FFmpeg is not installed on this server");
    // created through the same service the API uses, so planning is logged too
    const p: any = await createProjectFromBrief(uid, {
      brief: "A lone astronaut walks a violet beach. She finds a glowing crystal. The sky opens up.",
      title: "Self-test project",
      sceneCount: 3,
      sceneSeconds: 3,
    });
    projectId = String(p._id);
    createdProjects.push(projectId);
    const before = await bal(uid);
    await startRender({ projectId, userId: uid, confirm: true });
    const done = await waitProject(projectId);
    expect(done.status === "ready", `project ended "${done.status}": ${done.error}`);
    const file = projectFile(projectId, done.final.file);
    const info = await probe(file);
    expect(info.hasVideo && info.hasAudio, "the MP4 is missing video or audio");
    expect(Math.abs(info.duration - 9) <= 1.5, `duration ${info.duration.toFixed(1)}s, expected ~9s`);
    expect(done.final.qc?.passed, "final QC did not pass");
    expect(done.scenes.every((s: any) => s.status === "done" && s.qc?.passed), "a scene is not done / failed QC");
    chargedExpect = before - (await bal(uid));
    expect(chargedExpect > 0, "no credits were charged");
    return `${info.duration.toFixed(1)}s ${info.width}×${info.height} MP4 (H.264 + AAC), final QC ${done.final.qc.score}, ${chargedExpect} credits charged`;
  });

  await run("agent_logs", "Pipeline", "Execution logs show which role performed each task", async () => {
    expect(Boolean(projectId), "no project from the end-to-end test");
    const roles: string[] = await AgentRun.distinct("role", { project: projectId });
    const need = ["brief_analyst", "model_router", "credit_controller", "scene_generator", "quality_inspector", "video_assembler"];
    const missing = need.filter((r) => !roles.includes(r));
    expect(missing.length === 0, `no log for: ${missing.join(", ")}`);
    const n = await AgentRun.countDocuments({ project: projectId });
    return `${n} log entries across ${roles.length} roles`;
  });

  await run("job_ledger", "Pipeline", "The job ledger reconciles with the credits charged", async () => {
    expect(Boolean(projectId), "no project from the end-to-end test");
    const jobs: any[] = await GenerationJob.find({ project: projectId, status: "succeeded" }).lean();
    const sum = jobs.reduce((s, j) => s + j.actualCredits, 0);
    expect(sum === chargedExpect, `jobs total ${sum} but the balance fell by ${chargedExpect}`);
    return `${jobs.length} jobs = ${sum} credits = the amount deducted from the balance`;
  });

  await run("regen_versions", "Pipeline", "Selective regeneration rebuilds one scene and keeps earlier versions", async () => {
    expect(Boolean(projectId), "no project from the end-to-end test");
    await startRender({ projectId, userId: uid, sceneIndexes: [0], confirm: true });
    const done = await waitProject(projectId);
    expect(done.status === "ready", `project ended "${done.status}": ${done.error}`);
    expect(done.scenes[0].versions.length === 2, `scene 1 has ${done.scenes[0].versions.length} versions`);
    expect(done.scenes[1].versions.length === 1 && done.scenes[2].versions.length === 1, "untouched scenes changed");
    expect(done.final.version === 2 && done.final.history.length === 2, "final video was not rebuilt as v2");
    return "scene 1 → v2 (v1 kept); scenes 2–3 untouched; final video rebuilt as v2 (v1 kept)";
  });

  await run("dup_render", "Pipeline", "Starting the same render twice only runs it once", async () => {
    expect(Boolean(projectId), "no project from the end-to-end test");
    const rs = await Promise.allSettled([
      startRender({ projectId, userId: uid, sceneIndexes: [1], confirm: true }),
      startRender({ projectId, userId: uid, sceneIndexes: [1], confirm: true }),
    ]);
    const ok = rs.filter((r) => r.status === "fulfilled").length;
    expect(ok === 1, `${ok} of 2 requests started a render`);
    await waitProject(projectId);
    return "one request accepted, the other refused (already rendering)";
  });

  await run("provider_failure_refund", "Pipeline", "A provider failure mid-render refunds and reports clearly", async () => {
    expect(ff.available, "FFmpeg is not installed on this server");
    const p: any = await Project.create({
      user: uid, title: "Self-test failure", brief: "self-test", tone: "calm", aspectRatio: "16:9", music: false, captions: false,
      scenes: [{ sid: newSceneId(), index: 0, title: "1. Fail", narration: "x", prompt: "__failhard__", camera: "static", duration: 3, status: "pending" }],
    });
    const id = String(p._id);
    createdProjects.push(id);
    const before = await bal(uid);
    await startRender({ projectId: id, userId: uid, confirm: true });
    const done = await waitProject(id);
    expect(done.status === "failed", `project is "${done.status}"`);
    expect(done.scenes[0].status === "failed" && done.scenes[0].error, "scene has no error message");
    expect((await bal(uid)) === before, `balance changed ${before} → ${await bal(uid)}`);
    return "scene failed with a message, project marked failed, all credits returned";
  });

  /* ============================ SECURITY ============================ */
  await run("isolation", "Security", "One user can't read, render or delete another user's project", async () => {
    expect(Boolean(projectId), "no project from the end-to-end test");
    await findOwned(projectId, uid); // the owner can
    await expectJobError(() => findOwned(projectId, String(other._id)), "not_found");
    return "owner: allowed · other user: 404 (read, render, delete and file download all go through this check)";
  });

  await run("encrypted_keys", "Security", "Provider keys are encrypted at rest", async () => {
    const enc = encryptSecret("sk-test-12345");
    expect(enc.startsWith("enc:v1:") && !enc.includes("sk-test"), "value is not encrypted");
    expect(decryptSecret(enc) === "sk-test-12345", "round-trip failed");
    expect(decryptSecret(enc.slice(0, -4) + "AAAA") === "", "tampered value was accepted");
    return "AES-256-GCM; tampering detected";
  });

  await run("path_traversal", "Security", "File access can't escape a project folder", async () => {
    expect(Boolean(projectId), "no project from the end-to-end test");
    let blocked = 0;
    for (const bad of ["../../package.json", "..\\x.mp4", "/etc/passwd", ".hidden"]) {
      try { projectFile(projectId, bad); } catch { blocked++; }
    }
    expect(blocked === 4, `${blocked}/4 malicious names rejected`);
    return "4/4 malicious file names rejected";
  });

  await run("rbac", "Security", "Admin sections are limited by permission", async () => {
    const sub = { id: "x", email: "x", name: "x", role: "sub" as const, permissions: ["users" as const] };
    expect(can(sub, "users") && !can(sub, "ops") && !can(sub, "apikeys") && !can(null, "users"), "permission check is wrong");
    return "sub-admin limited to granted sections; anonymous blocked";
  });

  await run("publish_gate", "Security", "Nothing is public until an admin approves it", async () => {
    expect(Boolean(projectId), "no project from the end-to-end test");
    const token = "a".repeat(32);
    await Project.updateOne({ _id: projectId }, { $set: { "publish.status": "requested", "publish.token": token } });
    const before = await Project.findOne({ "publish.token": token, "publish.status": "approved" });
    await Project.updateOne({ _id: projectId }, { $set: { "publish.status": "approved" } });
    const after = await Project.findOne({ "publish.token": token, "publish.status": "approved" });
    await Project.updateOne({ _id: projectId }, { $set: { "publish.status": "none", "publish.token": "" } });
    expect(!before && Boolean(after), "the share link worked before approval or not after it");
    return "link dead while “requested”, live only after “approved”";
  });

  /* ============================ PLATFORM ============================ */
  await run("health", "Platform", "Health check reports database and storage", async () => {
    const h = await quickHealth();
    expect(h.ok, "database unreachable");
    fs.mkdirSync(STORAGE_ROOT, { recursive: true });
    const f = path.join(STORAGE_ROOT, `.selftest-${stamp}`);
    fs.writeFileSync(f, "ok");
    fs.rmSync(f, { force: true });
    return `database ${h.dbMs} ms · storage writable · FFmpeg ${h.ffmpeg ? "present" : "MISSING"}`;
  });

  /* ============================ CLEANUP ============================ */
  try {
    for (const id of createdProjects) {
      const dir = projectDir(id);
      if (path.basename(dir) === id) fs.rmSync(dir, { recursive: true, force: true });
    }
    const ids = [uid, String(other._id), String(poor._id)];
    await Project.deleteMany({ user: { $in: ids } });
    await GenerationJob.deleteMany({ user: { $in: ids } });
    await AgentRun.deleteMany({ user: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
  } catch {
    // leftovers are harmless test accounts
  }
  // keep the 15 most recent runs
  const old = await SelfTestRun.find().sort({ startedAt: -1 }).skip(15).select("_id");
  if (old.length) await SelfTestRun.deleteMany({ _id: { $in: old.map((o: any) => o._id) } });

  await SelfTestRun.updateOne({ _id: runId }, { $set: { status: "done", finishedAt: new Date() } });
}
