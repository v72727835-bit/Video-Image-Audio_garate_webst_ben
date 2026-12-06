"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus, Zap, ArrowRight, ArrowUpRight, Camera, ImageIcon, Film, Mic, Wallet, Calculator,
  Play, Clock, Loader2, CheckCircle2, AlertTriangle, LayoutPanelTop, Receipt,
  MoreHorizontal, ChevronDown,
} from "lucide-react";
import { useAppSelector } from "@/store/hooks";
import { cn } from "@/lib/cn";

interface Gen { _id: string; kind: "image" | "video" | "audio"; prompt: string; outputs: string[]; thumbnail?: string; createdAt: string; mock?: boolean; duration?: number }
interface Project { id?: string; _id?: string; title: string; status: string; step?: string; aspectRatio?: string; scenes?: number; done?: number; seconds?: number; final?: { file?: string; duration?: number }; updatedAt?: string; createdAt?: string }
interface WalletData { available: number; monthSpent: number; consumed: number; planAllowance: number; inrPerCredit: number }

const QUICK = [
  { href: "/dashboard/product", title: "Product Photoshoot", desc: "Studio, lifestyle & campaign images", Icon: Camera },
  { href: "/dashboard/product", title: "Product-to-Image", desc: "Generate product images from references", Icon: ImageIcon },
  { href: "/dashboard/product", title: "Product-to-Video", desc: "Turn product & images into video ads", Icon: Film },
  { href: "/dashboard/audio", title: "Script & Voice", desc: "Create scripts, generate voice & lip-sync", Icon: Mic },
];

const statusChip: Record<string, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  ready: { label: "Completed", cls: "bg-teal/15 text-teal", Icon: CheckCircle2 },
  rendering: { label: "Running", cls: "bg-brand/15 text-brand-light", Icon: Loader2 },
  assembling: { label: "Running", cls: "bg-brand/15 text-brand-light", Icon: Loader2 },
  draft: { label: "Draft", cls: "bg-white/5 text-faint", Icon: Clock },
  failed: { label: "Failed", cls: "bg-danger/15 text-danger", Icon: AlertTriangle },
};

export default function OverviewPage() {
  const user = useAppSelector((s) => s.auth.user);
  const [items, setItems] = useState<Gen[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [g, p, w] = await Promise.all([
      fetch("/api/generations?kind=all"),
      fetch("/api/projects"),
      fetch("/api/wallet"),
    ]);
    if (g.ok) setItems((await g.json()).items || []);
    if (p.ok) { const d = await p.json(); setProjects(d.items || d.projects || (Array.isArray(d) ? d : [])); }
    if (w.ok) setWallet((await w.json()).summary);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const company = user?.name || "there";
  const videos = items.filter((i) => i.kind === "video").length;
  const images = items.filter((i) => i.kind === "image").length;
  const credits = user?.credits ?? 0;
  const inr = wallet ? (credits * wallet.inrPerCredit).toFixed(0) : null;
  const usedPct = wallet && wallet.planAllowance > 0 ? Math.min(100, (wallet.monthSpent / wallet.planAllowance) * 100) : 0;
  const pid = (p: Project) => p.id || p._id || "";
  const activeJobs = projects.filter((p) => ["rendering", "assembling", "draft"].includes(p.status)).slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Top band */}
      <div className="grid gap-5 lg:grid-cols-[1fr_minmax(380px,460px)]">
        <div className="flex flex-col justify-between gap-5">
          <div>
            <h1 className="font-display text-[26px] font-bold tracking-tight text-ink sm:text-[30px]">
              Welcome back, {company} <span>👋</span>
            </h1>
            <p className="mt-2 max-w-md text-sm text-muted">
              Create product videos, ads and marketing content with your AI production team.
            </p>
          </div>
          <Link href="/dashboard/projects" className="btn-sheen inline-flex h-12 w-fit items-center gap-2.5 rounded-xl bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-semibold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)]">
            <Plus className="h-5 w-5" /> Create New Project
          </Link>
        </div>

        {/* Wallet + usage */}
        <div className="card flex gap-5 bg-gradient-to-br from-brand/12 to-indigo/5 p-5">
          <div className="flex-1">
            <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft"><Wallet className="h-4 w-4 text-brand-light" /> Credit Wallet</p>
            <p className="mt-2 font-display text-[28px] font-bold leading-none text-ink">{credits.toLocaleString()} <span className="text-xs font-normal text-muted">credits</span></p>
            <p className="mt-1.5 text-[11px] text-faint">{inr ? `≈ ₹${Number(inr).toLocaleString()} value` : " "}</p>
            <p className="text-[11px] text-faint">Plan: {cap(user?.plan)}</p>
            <Link href="/dashboard/billing" className="mt-2.5 inline-flex h-7 items-center rounded-lg bg-brand/20 px-3 text-xs font-semibold text-brand-light hover:bg-brand/30">Top Up</Link>
          </div>
          <div className="w-px bg-line" />
          <div className="flex-1">
            <p className="text-xs font-semibold text-ink-soft">This Month Usage</p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-base">
              <div className="h-full rounded-full bg-gradient-to-r from-brand-light to-indigo" style={{ width: `${usedPct}%` }} />
            </div>
            <p className="mt-2 text-[11px] text-muted">{wallet ? `${wallet.monthSpent.toLocaleString()} / ${wallet.planAllowance.toLocaleString()} credits (${Math.round(usedPct)}%)` : "—"}</p>
            <Link href="/dashboard/billing" className="mt-1.5 inline-block text-[11px] font-medium text-brand-light hover:text-brand">View Finance &amp; Credits →</Link>
          </div>
        </div>
      </div>

      {/* Main grid */}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {/* Stat tiles */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat Icon={LayoutPanelTop} label="Projects" value={projects.length} sub="total projects" />
            <Stat Icon={Film} label="Videos Generated" value={videos} sub="all time" />
            <Stat Icon={ImageIcon} label="Images Generated" value={images} sub="all time" />
            <Stat Icon={Zap} label="Credits Used" value={wallet?.consumed ?? 0} sub={wallet ? `${Math.round(usedPct)}% of plan` : ""} />
          </div>

          {/* Recent projects */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-ink">Recent Projects</h2>
              <Link href="/dashboard/projects" className="text-xs font-medium text-brand-light hover:text-brand">View All Projects →</Link>
            </div>
            {loading ? (
              <div className="card flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>
            ) : projects.length === 0 && items.length === 0 ? (
              <Link href="/dashboard/projects" className="card flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-muted hover:border-brand/40">
                <Film className="h-7 w-7 text-faint" /> No projects yet — create your first AI video project.
              </Link>
            ) : (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {(projects.length ? projects.slice(0, 4).map((p) => ({
                  key: pid(p), title: p.title, sub: `AI Video · ${rel(p.updatedAt || p.createdAt)}`,
                  status: p.status, thumb: p.final?.file ? `/api/projects/${pid(p)}/files/${p.final.file}` : "", kind: "video" as const,
                  dur: p.final?.duration, href: `/dashboard/projects/${pid(p)}`,
                })) : items.slice(0, 4).map((g) => ({
                  key: g._id, title: g.prompt, sub: `${g.kind} · ${rel(g.createdAt)}`, status: "ready",
                  thumb: g.outputs[0], kind: g.kind, dur: g.duration, href: "/dashboard/gallery",
                }))).map((c) => {
                  const chip = statusChip[c.status] || statusChip.ready;
                  return (
                    <Link key={c.key} href={c.href} className="card group overflow-hidden p-0 transition-all hover:border-brand/40">
                      <div className="relative aspect-video bg-surface">
                        {c.thumb && c.kind !== "audio" ? (
                          c.kind === "video" ? (
                            // eslint-disable-next-line jsx-a11y/media-has-caption
                            <video src={`${c.thumb}#t=0.1`} className="h-full w-full object-cover" />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={c.thumb} alt={c.title} className="h-full w-full object-cover" />
                          )
                        ) : (
                          <div className="flex h-full items-center justify-center"><Play className="h-6 w-6 text-faint" /></div>
                        )}
                        <span className="absolute inset-0 flex items-center justify-center bg-black/10 opacity-0 transition-opacity group-hover:opacity-100">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"><Play className="h-4 w-4 fill-white" /></span>
                        </span>
                        {c.dur ? <span className="absolute bottom-2 right-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">▶ 0:{String(Math.round(c.dur)).padStart(2, "0")}</span> : null}
                      </div>
                      <div className="p-3">
                        <p className="truncate text-[13px] font-semibold text-ink">{c.title || "Untitled"}</p>
                        <p className="mt-0.5 truncate text-[11px] text-muted">{c.sub}</p>
                        <span className={cn("mt-2 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold", chip.cls)}>
                          <chip.Icon className={cn("h-3 w-3", (c.status === "rendering" || c.status === "assembling") && "animate-spin")} /> {chip.label}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active jobs */}
          <section className="card p-0">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="font-display text-base font-semibold text-ink">Active Jobs <span className="text-muted">({activeJobs.length})</span></h2>
              <div className="flex items-center gap-3">
                <span className="hidden items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-muted sm:inline-flex">All Jobs <ChevronDown className="h-3.5 w-3.5" /></span>
                <Link href="/dashboard/projects" className="text-xs font-medium text-brand-light hover:text-brand">View Job History →</Link>
              </div>
            </div>
            {activeJobs.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">No active jobs. New renders will show here with live progress.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-faint">
                      <th className="px-5 py-2.5 font-semibold">Job</th>
                      <th className="px-3 py-2.5 font-semibold">Workflow / Module</th>
                      <th className="px-3 py-2.5 font-semibold">Progress</th>
                      <th className="px-3 py-2.5 font-semibold">Status</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Est. Cost</th>
                      <th className="px-5 py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeJobs.map((p) => {
                      const chip = statusChip[p.status] || statusChip.draft;
                      const spinning = p.status === "rendering" || p.status === "assembling";
                      const pct = p.scenes ? Math.round(((p.done || 0) / p.scenes) * 100) : p.status === "ready" ? 100 : 0;
                      const cost = (p.seconds || 0) * 16;
                      return (
                        <tr key={pid(p)} className="border-t border-line-soft">
                          <td className="px-5 py-3">
                            <Link href={`/dashboard/projects/${pid(p)}`} className="block max-w-[180px] truncate font-medium text-ink-soft hover:text-ink">{p.title}</Link>
                          </td>
                          <td className="px-3 py-3"><span className="inline-flex items-center gap-1.5 text-muted"><Film className="h-3.5 w-3.5 text-faint" /> {p.step || "Video Generation"}</span></td>
                          <td className="px-3 py-3">
                            {spinning || pct > 0 ? (
                              <span className="flex items-center gap-2">
                                <span className="h-1.5 w-20 overflow-hidden rounded-full bg-base"><span className="block h-full rounded-full bg-gradient-to-r from-brand-light to-indigo" style={{ width: `${pct}%` }} /></span>
                                <span className="text-[11px] text-faint">{pct}%</span>
                              </span>
                            ) : <span className="text-faint">—</span>}
                          </td>
                          <td className="px-3 py-3"><span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold", chip.cls)}><chip.Icon className={cn("h-3 w-3", spinning && "animate-spin")} /> {chip.label}</span></td>
                          <td className="px-3 py-3 text-right text-xs text-ink-soft">{cost ? `${cost.toLocaleString()} cr` : "—"}</td>
                          <td className="px-5 py-3 text-right"><Link href={`/dashboard/projects/${pid(p)}`} className="inline-flex text-faint hover:text-ink"><MoreHorizontal className="h-4 w-4" /></Link></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right rail */}
        <div className="space-y-5">
          <div className="card p-5">
            <div className="mb-1 flex items-center gap-2"><Zap className="h-4 w-4 text-brand-light" /><h2 className="font-display text-base font-semibold text-ink">Quick Create</h2></div>
            <p className="mb-4 text-xs text-muted">Start a common workflow with a guided setup.</p>
            <div className="space-y-2">
              {QUICK.map((q) => (
                <Link key={q.title} href={q.href} className="group flex items-center gap-3 rounded-xl border border-line bg-surface/50 p-3 transition-all hover:border-brand/40">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand/25 to-indigo/10 text-brand-light ring-1 ring-brand/20"><q.Icon className="h-[18px] w-[18px]" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold text-ink">{q.title}</span><span className="block truncate text-[11px] text-muted">{q.desc}</span></span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-faint transition-colors group-hover:text-brand-light" />
                </Link>
              ))}
            </div>
          </div>

          {/* Cost estimate preview */}
          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2"><Calculator className="h-4 w-4 text-brand-light" /><h2 className="font-display text-base font-semibold text-ink">Cost Estimate <span className="text-muted">(Preview)</span></h2></div>
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-line bg-surface/40 p-2.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand/25 to-indigo/10 text-brand-light ring-1 ring-brand/20"><Film className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-ink">Sample — Product Video</span>
                <span className="block truncate text-[11px] text-muted">Product-to-Video · 30s · 16:9 · 1080p</span>
              </span>
            </div>
            <div className="space-y-2 rounded-xl border border-line bg-surface/40 p-3 text-xs">
              <Row label="Video generation (30s)" value="480 credits" />
              <Row label="Voice (narration)" value="120 credits" />
              <Row label="Lip-sync & finishing" value="80 credits" />
              <div className="my-1 border-t border-line" />
              <div className="flex items-center justify-between"><span className="font-semibold text-ink">Estimated total</span><span className="font-display text-base font-bold text-brand-light">680 credits</span></div>
            </div>
            <Link href="/dashboard/projects" className="btn-sheen mt-3 flex h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo text-sm font-semibold text-white">
              <Receipt className="h-4 w-4" /> Create with This Estimate
            </Link>
            <p className="mt-2 flex items-center gap-1 text-[10px] text-faint"><ArrowUpRight className="h-3 w-3" /> Real cost is shown and reserved before each job runs.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ Icon, label, value, sub }: { Icon: typeof Zap; label: string; value: number; sub?: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 text-[11px] text-muted"><Icon className="h-4 w-4 text-brand-light" /> {label}</div>
      <p className="mt-2 font-display text-[26px] font-bold leading-none text-ink">{value.toLocaleString()}</p>
      {sub ? <p className="mt-1.5 text-[10px] text-faint">{sub}</p> : null}
    </div>
  );
}
function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between"><span className="text-muted">{label}</span><span className="text-ink-soft">{value}</span></div>;
}
function cap(s?: string) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Free"; }
function rel(iso?: string) {
  if (!iso) return "recently";
  const d = Date.now() - new Date(iso).getTime();
  const m = Math.floor(d / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
