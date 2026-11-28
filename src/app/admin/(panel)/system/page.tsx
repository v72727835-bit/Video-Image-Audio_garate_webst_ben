"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, DatabaseBackup, LifeBuoy } from "lucide-react";
import { PageHead, Spinner, GhostBtn, PrimaryBtn } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

interface Check { id: string; label: string; status: "ok" | "warn" | "fail"; detail: string }
interface Health {
  status: "ok" | "warn" | "fail"; checks: Check[]; time: string;
  runtime: { node: string; uptimeSec: number; rssMb: number; heapMb: number; env: string };
}

const icon = {
  ok: <CheckCircle2 className="h-5 w-5 text-teal" />,
  warn: <AlertTriangle className="h-5 w-5 text-amber" />,
  fail: <XCircle className="h-5 w-5 text-danger" />,
};
const ring = { ok: "border-teal/30", warn: "border-amber/30", fail: "border-danger/40" };
const headline = { ok: "All systems healthy", warn: "Running, with warnings", fail: "Needs attention" };

export default function SystemPage() {
  const [h, setH] = useState<Health | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetch("/api/admin/system");
    setH(await r.json());
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function recover() {
    const r = await fetch("/api/admin/jobs", { method: "POST" });
    const d = await r.json();
    setMsg(`${d.recovered} stuck job(s) failed and refunded.`);
    load();
  }

  const up = h ? `${Math.floor(h.runtime.uptimeSec / 3600)}h ${Math.floor((h.runtime.uptimeSec % 3600) / 60)}m` : "";

  return (
    <div className="space-y-6">
      <PageHead title="System health" desc="Live checks of the database, video engine, storage, providers and the credit ledger.">
        <GhostBtn onClick={load}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh</GhostBtn>
      </PageHead>
      {msg && <p className="rounded-xl border border-teal/30 bg-teal/10 px-4 py-2.5 text-sm text-teal">{msg}</p>}

      {!h ? <Spinner /> : (
        <>
          <div className={cn("card flex items-center gap-3 border p-5", ring[h.status])}>
            {icon[h.status]}
            <div>
              <p className="font-display text-lg font-semibold text-ink">{headline[h.status]}</p>
              <p className="text-xs text-muted">Checked {new Date(h.time).toLocaleTimeString()} · Node {h.runtime.node} · up {up} · {h.runtime.rssMb} MB memory</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {h.checks.map((c) => (
              <div key={c.id} className={cn("card flex items-start gap-3 p-4", c.status === "fail" && "border-danger/30")}>
                <span className="mt-0.5 shrink-0">{icon[c.status]}</span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{c.label}</p>
                  <p className="text-xs text-muted">{c.detail}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card space-y-3 p-5">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink"><DatabaseBackup className="h-4 w-4 text-brand-light" /> Backup export</h2>
              <p className="text-xs text-muted">
                Download the credit ledger, jobs, payments, users (without passwords), models, settings and audit log as one JSON file.
                Secrets and API keys are never included. This is an application-level export — a scheduled database backup should still run on your host.
              </p>
              <a href="/api/admin/backup" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-brand-light to-indigo px-5 py-2.5 text-sm font-medium text-white">
                <DatabaseBackup className="h-4 w-4" /> Download backup
              </a>
            </div>
            <div className="card space-y-3 p-5">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink"><LifeBuoy className="h-4 w-4 text-brand-light" /> Recovery</h2>
              <p className="text-xs text-muted">
                If the app restarts mid-render, unfinished jobs are failed and refunded automatically. You can also run that sweep now.
              </p>
              <PrimaryBtn onClick={recover}>Recover stale jobs</PrimaryBtn>
            </div>
          </div>

          <p className="text-xs text-faint">
            For uptime monitoring, point a monitor at <code className="text-ink-soft">/api/health</code> — it returns 200 when the database is reachable and 503 when it is not.
          </p>
        </>
      )}
    </div>
  );
}
