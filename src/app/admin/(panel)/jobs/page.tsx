"use client";

import { useCallback, useEffect, useState } from "react";
import { ListChecks, CheckCircle2, RotateCcw, Timer, IndianRupee, LifeBuoy } from "lucide-react";
import { PageHead, Spinner, Empty, Kpi, Pill, GhostBtn, when } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

interface Job {
  id: string; user: { email: string } | null; task: string; provider: string; modelKey: string; fallbackFrom: string;
  status: string; estimate: number; reserved: number; actual: number; overrun: number; attempts: number;
  costInr: number; latencyMs: number; error: string; createdAt: string;
}
interface Kpis {
  total: number; running: number; succeeded: number; refunded: number; failed: number; successRate: number;
  credits: number; costInr: number; avgLatencyMs: number; retriedJobs: number;
}

const tone: Record<string, "green" | "amber" | "red" | "gray" | "violet"> = {
  succeeded: "green", running: "amber", refunded: "violet", failed: "red", queued: "gray",
};

export default function JobsPage() {
  const [items, setItems] = useState<Job[]>([]);
  const [k, setK] = useState<Kpis | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("all");
  const [task, setTask] = useState("all");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/jobs?status=${status}&task=${task}`);
    const d = await r.json();
    setItems(d.items || []);
    setK(d.kpis || null);
    setLoading(false);
  }, [status, task]);
  useEffect(() => { load(); }, [load]);

  async function recover() {
    const r = await fetch("/api/admin/jobs", { method: "POST" });
    const d = await r.json();
    setMsg(`${d.recovered} stuck job(s) failed and refunded.`);
    load();
  }

  return (
    <div className="space-y-6">
      <PageHead title="Job ledger" desc="Every billable job: what was estimated, reserved and charged, which model ran, retries, and our real cost.">
        <GhostBtn onClick={recover}><LifeBuoy className="h-4 w-4" /> Recover stale jobs</GhostBtn>
      </PageHead>
      {msg && <p className="rounded-xl border border-teal/30 bg-teal/10 px-4 py-2.5 text-sm text-teal">{msg}</p>}

      {k && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Jobs" value={k.total.toLocaleString()} sub={`${k.running} running now`} icon={<ListChecks className="h-5 w-5" />} />
          <Kpi label="Success rate" value={`${k.successRate}%`} sub={`${k.succeeded} ok · ${k.refunded} refunded · ${k.failed} failed`} tone="#2dd4bf" icon={<CheckCircle2 className="h-5 w-5" />} />
          <Kpi label="Retried jobs" value={k.retriedJobs} sub={`avg latency ${k.avgLatencyMs ? (k.avgLatencyMs / 1000).toFixed(1) + "s" : "—"}`} tone="#fbbf24" icon={<RotateCcw className="h-5 w-5" />} />
          <Kpi label="Our provider cost" value={`₹${k.costInr.toLocaleString("en-IN")}`} sub={`${k.credits.toLocaleString()} credits charged`} tone="#22d3ee" icon={<IndianRupee className="h-5 w-5" />} />
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <Seg value={status} set={setStatus} opts={["all", "succeeded", "running", "refunded", "failed"]} />
        <Seg value={task} set={setTask} opts={["all", "scene_video", "video", "image", "music", "voice", "assemble"]} />
      </div>

      {loading ? <Spinner /> : items.length === 0 ? <Empty>No jobs match.</Empty> : (
        <>
          <div className="card hidden overflow-x-auto p-0 lg:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-faint">
                  {["When", "User", "Task", "Model", "Status", "Est/Rsv", "Charged", "Tries", "Cost ₹", "Time"].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {items.map((j) => (
                  <tr key={j.id} className="border-b border-line-soft last:border-0 align-top hover:bg-white/[0.02]">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-faint">{when(j.createdAt)}</td>
                    <td className="max-w-[170px] truncate px-4 py-3 text-xs text-ink-soft">{j.user?.email || "—"}</td>
                    <td className="px-4 py-3 text-xs text-ink-soft">{j.task}</td>
                    <td className="px-4 py-3 text-xs text-ink-soft">{j.modelKey || "—"}{j.fallbackFrom && <span className="block text-[10px] text-amber">failed over from {j.fallbackFrom}</span>}</td>
                    <td className="px-4 py-3">
                      <Pill tone={tone[j.status] || "gray"}>{j.status}</Pill>
                      {j.error && <span className="mt-1 block max-w-[220px] truncate text-[10px] text-danger" title={j.error}>{j.error}</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-soft">{j.estimate}/{j.reserved}</td>
                    <td className="px-4 py-3 text-xs font-medium text-ink">{j.actual}{j.overrun > 0 && <span className="text-amber"> (+{j.overrun} absorbed)</span>}</td>
                    <td className={cn("px-4 py-3 text-xs", j.attempts > 1 ? "text-amber" : "text-ink-soft")}>{j.attempts}</td>
                    <td className="px-4 py-3 text-xs text-ink-soft">{j.costInr ? j.costInr.toFixed(2) : "—"}</td>
                    <td className="px-4 py-3 text-xs text-faint">{j.latencyMs ? (j.latencyMs / 1000).toFixed(1) + "s" : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 lg:hidden">
            {items.map((j) => (
              <div key={j.id} className="card p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium text-ink">{j.task} · {j.modelKey || "—"}</p>
                  <Pill tone={tone[j.status] || "gray"}>{j.status}</Pill>
                </div>
                <p className="mt-1 truncate text-xs text-faint">{j.user?.email || "—"} · {when(j.createdAt)}</p>
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-ink-soft">
                  <span>charged {j.actual}</span><span>·</span><span>tries {j.attempts}</span>
                  {j.costInr > 0 && <><span>·</span><span>₹{j.costInr.toFixed(2)}</span></>}
                </div>
                {j.error && <p className="mt-2 text-[11px] text-danger">{j.error}</p>}
              </div>
            ))}
          </div>
        </>
      )}
      <p className="flex items-center gap-1.5 text-xs text-faint"><Timer className="h-3.5 w-3.5" /> Showing the latest 150 jobs. Totals above cover all jobs.</p>
    </div>
  );
}

function Seg({ value, set, opts }: { value: string; set: (v: string) => void; opts: string[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1">
      {opts.map((o) => (
        <button key={o} onClick={() => set(o)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-all", value === o ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "text-muted hover:text-ink")}>
          {o.replace("_", " ")}
        </button>
      ))}
    </div>
  );
}
