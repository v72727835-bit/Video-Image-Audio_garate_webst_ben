import { connectDB } from "./db";
import { User } from "@/models/User";
import { GenerationJob } from "@/models/GenerationJob";
import { reserveCredits, settleCredits, refundCredits } from "./credits";
import { isPlanActive } from "./subscription";
import { getSetting } from "./settings";

export class JobError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "job_error") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Task = "image" | "video" | "scene_video" | "voice" | "music" | "assemble" | "avatar";

/** Can this user start new billable work right now? Throws a JobError if not. */
export async function assertCanStart(
  userId: string,
  estimate: number,
  opts: { concurrency?: boolean } = {}
) {
  await connectDB();
  const user = await User.findById(userId);
  if (!user) throw new JobError("Please sign in again.", 401, "unauthenticated");
  if (user.status === "suspended") {
    throw new JobError("Your account is suspended. Contact support.", 403, "suspended");
  }
  if (!(await getSetting("GENERATION_ENABLED"))) {
    throw new JobError("Generation is temporarily paused. Please try again later.", 503, "generation_disabled");
  }
  if (!isPlanActive(user)) {
    throw new JobError("Your plan has expired. Please renew a plan to keep generating.", 402, "plan_expired");
  }

  if (opts.concurrency !== false) {
    const max = await getSetting("MAX_CONCURRENT_JOBS");
    const running = await GenerationJob.countDocuments({ user: userId, status: "running" });
    if (running >= max) {
      throw new JobError(
        `You already have ${running} jobs running. Wait for one to finish.`,
        429,
        "too_many_jobs"
      );
    }
  }

  const cap = await getSetting("DAILY_CREDIT_CAP");
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const todays = await GenerationJob.find({
    user: userId,
    createdAt: { $gte: startOfDay },
    status: { $in: ["running", "succeeded"] },
  }).select("status actualCredits reservedCredits");
  const spent = todays.reduce(
    (s: number, j: { status: string; actualCredits: number; reservedCredits: number }) =>
      s + (j.status === "succeeded" ? j.actualCredits : j.reservedCredits),
    0
  );
  if (spent + estimate > cap) {
    throw new JobError(
      `Daily spending limit reached (${spent}/${cap} credits). Try again tomorrow.`,
      429,
      "daily_cap"
    );
  }

  const budget = (user as { monthlyBudget?: number }).monthlyBudget || 0;
  if (budget > 0) {
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);
    const month = await GenerationJob.find({
      user: userId,
      createdAt: { $gte: startOfMonth },
      status: { $in: ["running", "succeeded"] },
    }).select("status actualCredits reservedCredits");
    const monthSpent = month.reduce(
      (s: number, j: { status: string; actualCredits: number; reservedCredits: number }) =>
        s + (j.status === "succeeded" ? j.actualCredits : j.reservedCredits),
      0
    );
    if (monthSpent + estimate > budget) {
      throw new JobError(
        `Monthly budget reached (${monthSpent}/${budget} credits). Raise it in Finance & Credits to continue.`,
        402,
        "budget_reached"
      );
    }
  }

  if (user.credits < estimate) {
    throw new JobError(
      `Not enough credits: this needs ${estimate} and you have ${user.credits}.`,
      402,
      "insufficient_credits"
    );
  }
  return user;
}

export interface StartJobArgs {
  userId: string;
  task: Task;
  estimate: number;
  provider?: string;
  modelKey?: string;
  projectId?: string;
  sceneIndex?: number;
  idempotencyKey?: string;
  maxAttempts?: number;
  meta?: Record<string, unknown>;
  guard?: "full" | "balance" | "none"; // "none" when the caller already checked
}

/** Create a job and hold its credits. Duplicate keys return the original job. */
export async function startJob(a: StartJobArgs) {
  await connectDB();
  const key = a.idempotencyKey ? `${a.userId}:${a.idempotencyKey}` : undefined;
  if (key) {
    const existing = await GenerationJob.findOne({ idempotencyKey: key });
    if (existing) return { job: existing, duplicate: true as const };
  }

  if (a.guard !== "none") {
    await assertCanStart(a.userId, a.estimate, { concurrency: a.guard !== "balance" });
  }

  let job;
  try {
    job = await GenerationJob.create({
      user: a.userId,
      project: a.projectId,
      sceneIndex: a.sceneIndex,
      task: a.task,
      provider: a.provider || "",
      modelKey: a.modelKey || "",
      status: "queued",
      estimateCredits: a.estimate,
      maxAttempts: a.maxAttempts ?? (await getSetting("MAX_RETRIES")) + 1,
      idempotencyKey: key,
      meta: a.meta,
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000 && key) {
      const existing = await GenerationJob.findOne({ idempotencyKey: key });
      if (existing) return { job: existing, duplicate: true as const };
    }
    throw e;
  }

  const r =
    a.estimate > 0
      ? await reserveCredits(
          a.userId,
          String(job._id),
          a.estimate,
          `Reserved for ${a.task}`,
          a.projectId
        )
      : { ok: true as const };
  if (!r.ok) {
    job.status = "failed";
    job.error = "Not enough credits";
    job.finishedAt = new Date();
    await job.save();
    throw new JobError("Not enough credits to start this job.", 402, "insufficient_credits");
  }

  job.reservedCredits = a.estimate;
  job.status = "running";
  job.startedAt = new Date();
  job.heartbeatAt = new Date();
  await job.save();
  return { job, duplicate: false as const };
}

export async function heartbeat(jobId: string) {
  await connectDB();
  await GenerationJob.updateOne({ _id: jobId }, { $set: { heartbeatAt: new Date() } });
}

export interface FinishArgs {
  actualCredits: number;
  providerJobId?: string;
  attempts?: number;
  latencyMs?: number;
  modelKey?: string;
  provider?: string;
  fallbackFrom?: string;
}

/** Charge the real amount, release the unused part, mark the job succeeded. */
export async function finishJob(jobId: string, f: FinishArgs) {
  await connectDB();
  const job = await GenerationJob.findById(jobId);
  if (!job) throw new JobError("Job not found", 404, "not_found");
  if (job.status === "succeeded") return job; // duplicate callback — no double charge

  const s =
    job.reservedCredits > 0
      ? await settleCredits(
          String(job.user),
          String(job._id),
          job.reservedCredits,
          f.actualCredits,
          job.project ? String(job.project) : undefined
        )
      : { ok: true as const, used: 0, released: 0, overrun: 0 };
  if (!s.ok) return job;

  const inrPerCredit = await getSetting("INR_PER_CREDIT");
  job.status = "succeeded";
  job.actualCredits = s.used;
  job.overrun = s.overrun;
  job.attempts = f.attempts ?? job.attempts;
  // our real spend includes every attempt we paid the provider for, not just
  // the one the customer is billed for
  job.costInr = Math.round(s.used * inrPerCredit * Math.max(1, job.attempts || 1) * 100) / 100;
  job.providerJobId = f.providerJobId || job.providerJobId;
  job.latencyMs = f.latencyMs ?? job.latencyMs;
  if (f.modelKey) job.modelKey = f.modelKey;
  if (f.provider) job.provider = f.provider;
  if (f.fallbackFrom) job.fallbackFrom = f.fallbackFrom;
  job.finishedAt = new Date();
  await job.save();
  return job;
}

/** Mark a job failed and give the reservation back. */
export async function failJob(jobId: string, error: string, attempts?: number) {
  await connectDB();
  const job = await GenerationJob.findById(jobId);
  if (!job) return null;
  if (job.status === "refunded" || job.status === "succeeded") return job;

  const r =
    job.reservedCredits > 0
      ? await refundCredits(
          String(job.user),
          String(job._id),
          job.reservedCredits,
          `Job failed: ${error.slice(0, 120)}`,
          job.project ? String(job.project) : undefined
        )
      : { ok: true as const };
  job.status = job.reservedCredits > 0 && r.ok ? "refunded" : "failed";
  job.error = error.slice(0, 500);
  if (attempts !== undefined) job.attempts = attempts;
  job.finishedAt = new Date();
  await job.save();
  return job;
}

/** Jobs left "running" by a crashed/restarted process are failed and refunded. */
export async function recoverStaleJobs() {
  await connectDB();
  const timeout = await getSetting("JOB_TIMEOUT_SEC");
  const cutoff = new Date(Date.now() - timeout * 1000);
  const stale = await GenerationJob.find({
    status: "running",
    $or: [{ heartbeatAt: { $lt: cutoff } }, { heartbeatAt: null, startedAt: { $lt: cutoff } }],
  }).select("_id");
  let n = 0;
  for (const j of stale) {
    await failJob(String(j._id), "Timed out — the job stopped responding");
    n++;
  }
  return n;
}
