"use client";

import { useCallback, useEffect, useState } from "react";
import { PlayCircle, Download, CheckCircle2, XCircle, ShieldCheck, Loader2, Info } from "lucide-react";
import { PageHead, Spinner, Pill, PrimaryBtn, GhostBtn, when } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

type Label = "PASS" | "PARTIAL" | "MISSING" | "UNVERIFIED";
interface Row { id: string; group: string; requirement: string; status: Label; evidence: string; gap: string }
interface TestRes { id: string; group: string; title: string; status: "pass" | "fail"; detail: string; ms: number }
interface Data {
  overall: string;
  counts: Record<Label, number>;
  total: number;
  rows: Row[];
  run: { id: string; by: string; startedAt: string; finishedAt: string; passed: number; failed: number; results: TestRes[] } | null;
  running: { id: string; startedAt: string; done: number } | null;
}

const labelTone: Record<Label, string> = {
  PASS: "bg-teal/15 text-teal ring-1 ring-teal/30",
  PARTIAL: "bg-amber/15 text-amber ring-1 ring-amber/30",
  MISSING: "bg-danger/15 text-danger ring-1 ring-danger/30",
  UNVERIFIED: "bg-brand/15 text-brand-light ring-1 ring-brand/30",
};
const legend: Record<Label, string> = {
  PASS: "Implemented and demonstrated working",
  PARTIAL: "Partly implemented — see what remains",
  MISSING: "Not implemented",
  UNVERIFIED: "Built or claimed, but not demonstrated with evidence",
};
const overallTone: Record<string, string> = {
  "fully compliant": "border-teal/40 bg-teal/10 text-teal",
  "partially compliant": "border-amber/40 bg-amber/10 text-amber",
  "not compliant": "border-danger/40 bg-danger/10 text-danger",
};

export default function CompliancePage() {
  const [d, setD] = useState<Data | null>(null);
  const [starting, setStarting] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/compliance");
    setD(await r.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  const running = Boolean(d?.running);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [running, load]);

  async function start() {
    setStarting(true);
    await fetch("/api/admin/compliance", { method: "POST" });
    await load();
    setStarting(false);
  }

  function csv() {
    if (!d) return;
    const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [["Area", "Requirement", "Status", "Evidence", "What differs / remains"].map(esc).join(",")];
    d.rows.forEach((r) => lines.push([r.group, r.requirement, r.status, r.evidence, r.gap].map(esc).join(",")));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = "compliance-matrix.csv";
    a.click();
  }

  if (!d) return <Spinner />;
  const groups = Array.from(new Set(d.rows.map((r) => r.group)));

  return (
    <div className="space-y-6">
      <PageHead title="Blueprint compliance" desc="A feature-by-feature status, decided by running the system — not by whether a button exists.">
        <GhostBtn onClick={csv}><Download className="h-4 w-4" /> Export matrix (CSV)</GhostBtn>
        <PrimaryBtn onClick={start} loading={starting || running} disabled={running}>
          <PlayCircle className="h-4 w-4" /> {running ? `Running… ${d.running?.done ?? 0} checks` : "Run self-test"}
        </PrimaryBtn>
      </PageHead>

      {/* verdict */}
      <div className={cn("card border p-5", overallTone[d.overall])}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider opacity-80">Current delivery is</p>
            <p className="font-display text-2xl font-bold capitalize">{d.overall}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["PASS", "PARTIAL", "MISSING", "UNVERIFIED"] as Label[]).map((l) => (
              <span key={l} className={cn("rounded-lg px-3 py-1.5 text-xs font-semibold", labelTone[l])}>{d.counts[l]} {l}</span>
            ))}
          </div>
        </div>
        <p className="mt-3 text-xs opacity-90">
          {d.run
            ? `Last self-test: ${d.run.passed} of ${d.run.passed + d.run.failed} checks passed · ${when(d.run.finishedAt)} · by ${d.run.by}`
            : "No self-test has been run yet — most rows show UNVERIFIED until you run one."}
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(legend) as Label[]).map((l) => (
          <div key={l} className="flex items-start gap-2 text-xs text-muted">
            <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold", labelTone[l])}>{l}</span> {legend[l]}
          </div>
        ))}
      </div>

      <div className="card flex items-start gap-2 p-4 text-xs text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
        <span>
          The self-test creates temporary accounts, runs a <b className="text-ink-soft">real project end to end</b> on the <b className="text-ink-soft">demo engine</b> (so it never spends provider money),
          exercises every failure path, then deletes its accounts. Credit-ledger rows it writes are kept, because the ledger is append-only.
          <b className="text-ink-soft"> Real provider and live payment rows can only become PASS after a real job or payment has actually succeeded.</b>
        </span>
      </div>

      {groups.map((g) => (
        <section key={g}>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">{g}</h2>
          <div className="card divide-y divide-line p-0">
            {d.rows.filter((r) => r.group === g).map((r) => (
              <div key={r.id} className="grid gap-2 p-4 md:grid-cols-[1fr_110px_1.4fr] md:items-start md:gap-5">
                <p className="text-sm font-medium text-ink">{r.requirement}</p>
                <div><span className={cn("inline-block rounded-md px-2.5 py-1 text-[11px] font-bold", labelTone[r.status])}>{r.status}</span></div>
                <div className="space-y-1 text-xs">
                  {r.evidence && <p className="text-ink-soft"><span className="text-teal">✓</span> {r.evidence}</p>}
                  {r.gap && <p className="text-muted"><span className="text-amber">△</span> {r.gap}</p>}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* raw self-test results */}
      <section>
        <button onClick={() => setOpen((v) => !v)} className="mb-3 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-faint hover:text-ink-soft">
          <ShieldCheck className="h-4 w-4" /> Self-test evidence ({d.run ? d.run.results.length : 0} checks) {open ? "▲" : "▼"}
        </button>
        {open && d.run && (
          <div className="card divide-y divide-line-soft p-0">
            {d.run.results.map((t) => (
              <div key={t.id} className="flex items-start gap-3 px-4 py-3">
                {t.status === "pass" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink">{t.title} <Pill tone="gray" className="ml-1">{t.group}</Pill></p>
                  <p className={cn("text-xs", t.status === "pass" ? "text-muted" : "text-danger")}>{t.detail}</p>
                </div>
                <span className="shrink-0 text-[11px] text-faint">{t.ms}ms</span>
              </div>
            ))}
          </div>
        )}
        {running && <p className="mt-3 flex items-center gap-2 text-xs text-amber"><Loader2 className="h-3.5 w-3.5 animate-spin" /> A run is in progress — results appear here as each check finishes.</p>}
      </section>
    </div>
  );
}
