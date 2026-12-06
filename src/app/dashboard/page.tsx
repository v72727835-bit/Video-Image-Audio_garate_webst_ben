"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus, Zap, ArrowRight, Camera, ImageIcon, Clapperboard, Mic, Database,
  Film, LayoutPanelTop, CheckCircle2, Clock, Loader2, Wallet,
} from "lucide-react";
import { useAppSelector } from "@/store/hooks";
import { cn } from "@/lib/cn";

interface Gen {
  _id: string;
  kind: "image" | "video" | "audio";
  prompt: string;
  outputs: string[];
  thumbnail?: string;
  model?: string;
  createdAt: string;
  mock?: boolean;
}
interface WalletData {
  available: number;
  monthSpent: number;
  consumed: number;
  planAllowance: number;
  inrPerCredit: number;
}

const QUICK = [
  { href: "/dashboard/product", title: "Product Photoshoot", desc: "Studio, lifestyle & campaign images", Icon: Camera },
  { href: "/dashboard/product", title: "Product → Image", desc: "Generate product images from references", Icon: ImageIcon },
  { href: "/dashboard/product", title: "Product → Video", desc: "Turn products into video ads", Icon: Film },
  { href: "/dashboard/audio", title: "Script & Voice", desc: "Create scripts, voice & lip-sync", Icon: Mic },
];

export default function OverviewPage() {
  const user = useAppSelector((s) => s.auth.user);
  const [items, setItems] = useState<Gen[]>([]);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [g, w] = await Promise.all([fetch("/api/generations?kind=all"), fetch("/api/wallet")]);
    if (g.ok) setItems((await g.json()).items || []);
    if (w.ok) setWallet((await w.json()).summary);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const company = user?.name || "there";
  const videos = items.filter((i) => i.kind === "video").length;
  const images = items.filter((i) => i.kind === "image").length;
  const audio = items.filter((i) => i.kind === "audio").length;
  const credits = user?.credits ?? 0;
  const inr = wallet ? (credits * wallet.inrPerCredit).toFixed(2) : null;
  const usedPct = wallet && wallet.planAllowance > 0 ? Math.min(100, (wallet.monthSpent / wallet.planAllowance) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Top band: welcome + wallet */}
      <div className="grid gap-5 lg:grid-cols-[1fr_440px]">
        <div className="flex flex-col justify-between">
          <div>
            <h1 className="font-display text-[26px] font-bold tracking-tight text-ink sm:text-[30px]">
              Welcome back, {company} <span className="align-middle">👋</span>
            </h1>
            <p className="mt-2 max-w-md text-sm text-muted">
              Create product videos, ads and marketing content with your AI production team.
            </p>
          </div>
          <Link
            href="/dashboard/projects"
            className="btn-sheen mt-5 inline-flex h-12 w-fit items-center gap-2.5 rounded-xl bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-semibold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)]"
          >
            <Plus className="h-5 w-5" /> Create New Project
          </Link>
        </div>

        {/* Wallet card */}
        <div className="card flex flex-col gap-4 bg-gradient-to-br from-brand/12 to-indigo/5 p-5 sm:flex-row sm:gap-6">
          <div className="flex-1">
            <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
              <Wallet className="h-4 w-4 text-brand-light" /> Credit Wallet
            </p>
            <p className="mt-2 font-display text-3xl font-bold text-ink">
              {credits.toLocaleString()} <span className="text-sm font-normal text-muted">credits</span>
            </p>
            <p className="mt-1 text-[11px] text-faint">{inr ? `≈ ₹${Number(inr).toLocaleString()} value` : " "} · Plan: {cap(user?.plan)}</p>
            <Link href="/dashboard/billing" className="mt-3 inline-flex h-8 items-center rounded-lg bg-brand/20 px-3 text-xs font-semibold text-brand-light hover:bg-brand/30">
              Top Up
            </Link>
          </div>
          <div className="border-t border-line pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
            <p className="text-xs font-semibold text-ink-soft">This Month Usage</p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-base sm:w-40">
              <div className="h-full rounded-full bg-gradient-to-r from-brand-light to-indigo" style={{ width: `${usedPct}%` }} />
            </div>
            <p className="mt-2 text-[11px] text-muted">
              {wallet ? `${wallet.monthSpent.toLocaleString()} / ${wallet.planAllowance.toLocaleString()} credits (${Math.round(usedPct)}%)` : "—"}
            </p>
            <Link href="/dashboard/billing" className="mt-2 inline-block text-[11px] font-medium text-brand-light hover:text-brand">
              View Finance &amp; Credits →
            </Link>
          </div>
        </div>
      </div>

      {/* Main grid */}
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        {/* Left column */}
        <div className="space-y-5">
          {/* Stat tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat Icon={LayoutPanelTop} label="Projects" value={videos + images + audio} />
            <Stat Icon={Film} label="Videos Generated" value={videos} />
            <Stat Icon={ImageIcon} label="Images Generated" value={images} />
            <Stat Icon={Zap} label="Credits Used" value={wallet?.consumed ?? 0} />
          </div>

          {/* Recent creations */}
          <div className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-ink">Recent Creations</h2>
              <Link href="/dashboard/gallery" className="text-xs font-medium text-brand-light hover:text-brand">View All →</Link>
            </div>
            {loading ? (
              <div className="flex h-32 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-muted">
                <Clapperboard className="h-7 w-7 text-faint" />
                Nothing yet — start from a studio or create a project.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {items.slice(0, 4).map((g) => (
                  <Link key={g._id} href="/dashboard/gallery" className="group block">
                    <div className="relative aspect-video overflow-hidden rounded-xl bg-surface">
                      {g.kind === "audio" ? (
                        <div className="flex h-full items-center justify-center"><Mic className="h-6 w-6 text-accent" /></div>
                      ) : g.kind === "video" ? (
                        // eslint-disable-next-line jsx-a11y/media-has-caption
                        <video src={`${g.outputs[0]}#t=0.1`} className="h-full w-full object-cover" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={g.outputs[0]} alt={g.prompt} className="h-full w-full object-cover" />
                      )}
                      <span className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold capitalize text-white backdrop-blur">{g.kind}</span>
                    </div>
                    <p className="mt-1.5 line-clamp-1 text-xs text-ink-soft group-hover:text-ink">{g.prompt}</p>
                    <p className="text-[10px] text-faint">{g.model || ""} · {rel(g.createdAt)}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recent activity (real generations as rows) */}
          <div className="card p-0">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h2 className="font-display text-base font-semibold text-ink">Recent Activity</h2>
              <Link href="/dashboard/gallery" className="text-xs font-medium text-brand-light hover:text-brand">History →</Link>
            </div>
            {items.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">No activity yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-faint">
                    <th className="px-5 py-2 font-semibold">Creation</th>
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                    <th className="px-5 py-2 text-right font-semibold">When</th>
                  </tr>
                </thead>
                <tbody>
                  {items.slice(0, 5).map((g) => (
                    <tr key={g._id} className="border-t border-line-soft">
                      <td className="max-w-[220px] truncate px-5 py-2.5 text-ink-soft">{g.prompt}</td>
                      <td className="px-3 py-2.5 capitalize text-muted">{g.kind}</td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1 text-xs text-teal"><CheckCircle2 className="h-3.5 w-3.5" /> {g.mock ? "Demo" : "Completed"}</span>
                      </td>
                      <td className="px-5 py-2.5 text-right text-xs text-faint">{rel(g.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          <div className="card p-5">
            <div className="mb-1 flex items-center gap-2">
              <Zap className="h-4 w-4 text-brand-light" />
              <h2 className="font-display text-base font-semibold text-ink">Quick Create</h2>
            </div>
            <p className="mb-4 text-xs text-muted">Start a common workflow with a guided setup.</p>
            <div className="space-y-2">
              {QUICK.map((q) => (
                <Link key={q.title} href={q.href} className="group flex items-center gap-3 rounded-xl border border-line bg-surface/50 p-3 transition-all hover:border-brand/40">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand/25 to-indigo/10 text-brand-light ring-1 ring-brand/20">
                    <q.Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{q.title}</span>
                    <span className="block truncate text-[11px] text-muted">{q.desc}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-faint transition-colors group-hover:text-brand-light" />
                </Link>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2">
              <Database className="h-4 w-4 text-brand-light" />
              <h2 className="font-display text-base font-semibold text-ink">Your Studios</h2>
            </div>
            <div className="space-y-1.5 text-sm">
              {[
                ["AI Video Studio", "/dashboard/projects"],
                ["Image & Product", "/dashboard/product"],
                ["AI Actor Studio", "/dashboard/actor"],
                ["AI Clone Studio", "/dashboard/clone"],
                ["Brand Studio", "/dashboard/brand"],
                ["Ad Campaign", "/dashboard/ads"],
              ].map(([label, href]) => (
                <Link key={href} href={href} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-ink-soft hover:bg-white/[0.04]">
                  {label} <ArrowRight className="h-3.5 w-3.5 text-faint" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ Icon, label, value }: { Icon: typeof Zap; label: string; value: number }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 text-[11px] text-muted">
        <Icon className="h-4 w-4 text-brand-light" /> {label}
      </div>
      <p className="mt-2 font-display text-2xl font-bold text-ink">{value.toLocaleString()}</p>
    </div>
  );
}

function cap(s?: string) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Free";
}
function rel(iso: string) {
  const d = Date.now() - new Date(iso).getTime();
  const m = Math.floor(d / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
