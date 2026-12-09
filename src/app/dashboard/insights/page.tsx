"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TrendingUp, TrendingDown, Download, Sparkles, Loader2 } from "lucide-react";
import { LineArea } from "@/components/charts/LineArea";
import { HBars } from "@/components/charts/HBars";
import { Heatmap } from "@/components/charts/Heatmap";
import { Donut } from "@/components/charts/Donut";

interface Insights {
  days: number;
  labels: string[];
  series: Record<"video" | "image" | "audio", number[]>;
  total: number;
  prevTotal: number;
  credits: number;
  avgLatencySec: number;
  failRate: number;
  jobs: number;
  models: { label: string; value: number }[];
  aspects: { label: string; value: number }[];
  prompts: { text: string; runs: number }[];
  heat: number[][];
  recent: { date: string; kind: string; model: string; aspect: string; credits: number; status: string; prompt: string }[];
}

const COLORS = ["#8b5cf6", "#22d3ee", "#f472b6", "#fbbf24", "#2dd4bf", "#60a5fa"];
const RANGES = [
  { days: 30, label: "Last 30 days" },
  { days: 180, label: "Last 6 months" },
  { days: 365, label: "Last 12 months" },
];

export default function InsightsPage() {
  const [days, setDays] = useState(180);
  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true); setError(null);
    fetch(`/api/insights?days=${days}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Could not load analytics"); setData(d); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [days]);

  function exportCsv() {
    if (!data) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["date", "type", "model", "aspect", "credits", "status", "prompt"], ...data.recent.map((r) => [r.date, r.kind, r.model, r.aspect, r.credits, r.status, r.prompt])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" }));
    a.download = `aioxo-analytics-${days}d.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const growth = data && data.prevTotal > 0 ? Math.round(((data.total - data.prevTotal) / data.prevTotal) * 1000) / 10 : null;
  const stats = data ? [
    { label: "Total creations", value: data.total.toLocaleString(), delta: growth === null ? "first period" : `${growth >= 0 ? "+" : ""}${growth}% vs previous`, up: growth === null || growth >= 0 },
    { label: "Avg. generation time", value: data.avgLatencySec ? `${data.avgLatencySec}s` : "—", delta: `${data.jobs} jobs`, up: true },
    { label: "Credits spent", value: data.credits.toLocaleString(), delta: `${RANGES.find((r) => r.days === days)?.label.toLowerCase()}`, up: true },
    { label: "Failed jobs", value: `${data.failRate}%`, delta: "credits refunded automatically", up: data.failRate < 5 },
  ] : [];
  const hasSeries = data && Object.values(data.series).some((s) => s.some((v) => v > 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Analytics</h1>
          <p className="mt-1.5 text-sm text-muted">Your own creative output, from your real generations.</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink-soft outline-none">
            {RANGES.map((r) => <option key={r.days} value={r.days}>{r.label}</option>)}
          </select>
          <button type="button" onClick={exportCsv} disabled={!data || data.recent.length === 0} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink-soft hover:border-brand/40 disabled:opacity-50">
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {loading && !data && <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="card p-5">
                <p className="text-xs text-muted">{s.label}</p>
                <p className="mt-2 font-display text-2xl font-bold text-ink">{s.value}</p>
                <p className={`mt-1 inline-flex items-center gap-1 text-xs ${s.up ? "text-teal" : "text-amber"}`}>
                  {s.up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                  {s.delta}
                </p>
              </div>
            ))}
          </div>

          {data.total === 0 && (
            <div className="card p-6 text-center text-sm text-muted">
              No creations in this period yet. <Link href="/dashboard/video" className="text-brand-light hover:underline">Make your first video</Link> or <Link href="/dashboard/image" className="text-brand-light hover:underline">image</Link> and your analytics will fill in here.
            </div>
          )}

          <div className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-ink">Output over time</h2>
                <p className="text-xs text-muted">Creations per {days <= 60 ? "week" : "month"} by type</p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-ink-soft"><span className="h-2 w-2 rounded-full bg-brand" /> Video</span>
                <span className="inline-flex items-center gap-1.5 text-ink-soft"><span className="h-2 w-2 rounded-full bg-cyan" /> Image</span>
                <span className="inline-flex items-center gap-1.5 text-ink-soft"><span className="h-2 w-2 rounded-full bg-pink" /> Audio</span>
              </div>
            </div>
            {hasSeries ? (
              <LineArea
                series={[
                  { name: "video", color: "#8b5cf6", data: data.series.video },
                  { name: "image", color: "#22d3ee", data: data.series.image },
                  { name: "audio", color: "#f472b6", data: data.series.audio },
                ]}
                labels={data.labels}
                height={250}
              />
            ) : <p className="py-16 text-center text-xs text-muted">No data for this range.</p>}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="mb-4 font-display text-base font-semibold text-ink">Model usage</h2>
              {data.models.length ? <HBars data={data.models.map((m, i) => ({ ...m, color: COLORS[i % COLORS.length] }))} /> : <p className="py-8 text-center text-xs text-muted">No data yet.</p>}
            </div>
            <div className="card p-5">
              <h2 className="mb-1 font-display text-base font-semibold text-ink">Activity heatmap</h2>
              <p className="mb-4 text-xs text-muted">When you create, by hour and day (hover a cell for the count)</p>
              <Heatmap grid={data.heat} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="card p-5 lg:col-span-3">
              <h2 className="mb-4 font-display text-base font-semibold text-ink">Top prompts</h2>
              {data.prompts.length === 0 ? <p className="py-8 text-center text-xs text-muted">No prompts yet.</p> : (
                <div className="space-y-2.5">
                  {data.prompts.map((p, i) => (
                    <Link key={p.text} href={`/dashboard/image?prompt=${encodeURIComponent(p.text)}`} title="Reuse this prompt" className="flex items-center gap-3 rounded-xl border border-line bg-base/40 px-4 py-3 hover:border-brand/40">
                      <span className="font-display text-sm font-bold text-faint">{String(i + 1).padStart(2, "0")}</span>
                      <Sparkles className="h-4 w-4 shrink-0 text-brand-light" />
                      <p className="min-w-0 flex-1 truncate text-sm text-ink-soft">{p.text}</p>
                      <span className="shrink-0 rounded-md bg-brand/10 px-2 py-0.5 text-xs text-brand-light">{p.runs} run{p.runs === 1 ? "" : "s"}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
            <div className="card p-5 lg:col-span-2">
              <h2 className="mb-4 font-display text-base font-semibold text-ink">Aspect ratios</h2>
              {data.aspects.length ? (
                <Donut data={(() => {
                  const sum = data.aspects.reduce((s, a) => s + a.value, 0) || 1;
                  return data.aspects.map((a, i) => ({ label: a.label, value: Math.round((a.value / sum) * 100), color: COLORS[i % COLORS.length] }));
                })()} />
              ) : <p className="py-8 text-center text-xs text-muted">No data yet.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
