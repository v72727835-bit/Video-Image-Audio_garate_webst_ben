import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import { connectDB } from "./db";
import { GenerationJob } from "@/models/GenerationJob";
import { ProviderModel } from "@/models/ProviderModel";
import { ffmpegStatus } from "./media";
import { STORAGE_ROOT, diskUsage } from "./storage";
import { getKey } from "./keys";
import { reconcileLedger } from "./credits";

export interface Check {
  id: string;
  label: string;
  status: "ok" | "warn" | "fail";
  detail: string;
}

/** Resolve a promise, or fall back to a default value if it takes too long.
 * Keeps liveness/health checks from hanging on a slow or unreachable dependency. */
export function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    p.then((v) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(v);
      }
    }).catch(() => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(fallback);
      }
    });
  });
}

/** Cheap checks safe to expose to an uptime monitor. Both checks are bounded so
 * this never hangs — the deploy healthcheck and uptime pings depend on that. */
export async function quickHealth() {
  const t0 = Date.now();
  const [db, ff] = await Promise.all([
    withTimeout(
      (async () => {
        await connectDB();
        await mongoose.connection.db?.admin().ping();
        return true;
      })(),
      2500,
      false
    ),
    withTimeout(ffmpegStatus(), 2500, { available: false, version: "", ffprobe: false }),
  ]);
  return { ok: db, db, dbMs: Date.now() - t0, ffmpeg: ff.available, time: new Date().toISOString() };
}

export async function fullHealth() {
  const checks: Check[] = [];
  const q = await quickHealth();
  checks.push({
    id: "db",
    label: "Database",
    status: q.db ? "ok" : "fail",
    detail: q.db ? `Connected (${q.dbMs} ms)` : "Cannot reach MongoDB",
  });

  const ff = await ffmpegStatus();
  checks.push({
    id: "ffmpeg",
    label: "FFmpeg (video assembly)",
    status: ff.available ? "ok" : "fail",
    detail: ff.available
      ? `${ff.version}${ff.ffprobe ? "" : " — ffprobe missing (QC disabled)"}`
      : "Not installed. Videos can't be assembled until FFmpeg is available (see README).",
  });

  // storage is writable and has room
  try {
    fs.mkdirSync(STORAGE_ROOT, { recursive: true });
    const probe = path.join(STORAGE_ROOT, `.health-${Date.now()}`);
    fs.writeFileSync(probe, "ok");
    fs.rmSync(probe, { force: true });
    const u = diskUsage();
    checks.push({
      id: "storage",
      label: "Media storage",
      status: "ok",
      detail: `Writable · ${(u.bytes / 1024 / 1024).toFixed(1)} MB in ${u.files} files`,
    });
  } catch (e) {
    checks.push({ id: "storage", label: "Media storage", status: "fail", detail: `Not writable: ${(e as Error).message}` });
  }

  if (q.db) {
    await connectDB();
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const [stale, recent, failed] = await Promise.all([
      GenerationJob.countDocuments({ status: "running", heartbeatAt: { $lt: new Date(Date.now() - 600_000) } }),
      GenerationJob.countDocuments({ createdAt: { $gte: since }, status: { $in: ["succeeded", "failed", "refunded"] } }),
      GenerationJob.countDocuments({ createdAt: { $gte: since }, status: { $in: ["failed", "refunded"] } }),
    ]);
    checks.push({
      id: "stale",
      label: "Stuck jobs",
      status: stale ? "warn" : "ok",
      detail: stale ? `${stale} job(s) running with no heartbeat — use “Recover stale jobs”` : "None",
    });
    const rate = recent ? (failed / recent) * 100 : 0;
    checks.push({
      id: "failrate",
      label: "Job failure rate (24h)",
      status: rate > 25 ? "fail" : rate > 10 ? "warn" : "ok",
      detail: recent ? `${failed}/${recent} failed (${rate.toFixed(1)}%)` : "No jobs in the last 24h",
    });

    const models: any[] = await ProviderModel.find().lean();
    const cooling = models.filter((m) => m.disabledUntil && new Date(m.disabledUntil).getTime() > Date.now());
    const killed = models.filter((m) => !m.enabled);
    checks.push({
      id: "models",
      label: "Models",
      status: cooling.length || killed.length ? "warn" : "ok",
      detail: `${models.length - killed.length - cooling.length}/${models.length} available` +
        (killed.length ? ` · ${killed.length} killed` : "") +
        (cooling.length ? ` · ${cooling.length} cooling down` : ""),
    });

    const rec = await reconcileLedger();
    checks.push({
      id: "ledger",
      label: "Credit ledger reconciliation",
      status: rec.ok ? "ok" : "fail",
      detail: rec.ok ? `${rec.checked} accounts balanced` : `${rec.mismatches.length} account(s) don't match their ledger`,
    });
  }

  const leo = Boolean(await getKey("LEONARDO_API_KEY"));
  checks.push({
    id: "leonardo",
    label: "Leonardo key",
    status: leo ? "ok" : "warn",
    detail: leo ? "Configured — real generation enabled" : "Not set — the studio runs in demo mode",
  });
  const rz = Boolean((await getKey("RAZORPAY_KEY_ID")) && (await getKey("RAZORPAY_KEY_SECRET")));
  checks.push({
    id: "razorpay",
    label: "Razorpay keys",
    status: rz ? "ok" : "warn",
    detail: rz ? "Configured" : "Not set — customers can't pay yet",
  });
  const secret = process.env.JWT_SECRET;
  checks.push({
    id: "secret",
    label: "JWT secret",
    status: secret && secret.length >= 24 ? "ok" : "warn",
    detail: secret && secret.length >= 24 ? "Set" : "Missing or short — set a long random JWT_SECRET",
  });

  const mem = process.memoryUsage();
  return {
    status: checks.some((c) => c.status === "fail") ? "fail" : checks.some((c) => c.status === "warn") ? "warn" : "ok",
    checks,
    runtime: {
      node: process.version,
      uptimeSec: Math.round(process.uptime()),
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapMb: Math.round(mem.heapUsed / 1024 / 1024),
      env: process.env.NODE_ENV,
    },
    time: new Date().toISOString(),
  };
}
