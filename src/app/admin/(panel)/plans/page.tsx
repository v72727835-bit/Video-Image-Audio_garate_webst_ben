"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Pencil, X } from "lucide-react";
import { PLAN_LIST } from "@/lib/plans";

const FEATURES: Record<string, string[]> = {
  free: ["Image & short video", "Standard models", "Watermarked"],
  starter: ["Clean exports", "Basic templates", "Email support"],
  premium: ["Premium video", "Priority queue", "Brand kit"],
  business: ["Multiple seats", "Approvals", "Higher allowance"],
};

type Row = { id: string; name: string; priceLabel: string; price: number; credits: number; days: number; popular?: boolean };

const plans: Row[] = [
  { id: "free", name: "Free", priceLabel: "₹0", price: 0, credits: 150, days: 0 },
  ...PLAN_LIST.map((p) => ({ ...p, popular: p.id === "premium" })),
];

const packs = [
  { credits: "500", price: "₹199" },
  { credits: "1,500", price: "₹499" },
  { credits: "4,000", price: "₹1,199" },
];

export default function AdminPlans() {
  const [open, setOpen] = useState<Row | null>(null);
  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Plans & credits</h1>
        <p className="mt-1.5 text-sm text-muted">Subscription tiers as charged at checkout. To give a user credits or change their plan, use Users.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => (
          <div key={p.id} className={`relative flex flex-col rounded-2xl border p-5 ${p.popular ? "border-brand/50 bg-brand/[0.07]" : "border-line bg-surface/50"}`}>
            {p.popular && (
              <span className="absolute -top-2.5 left-4 rounded-full bg-gradient-to-r from-brand-light to-indigo px-2.5 py-0.5 text-[10px] font-semibold text-white">Popular</span>
            )}
            <div className="flex items-start justify-between">
              <div>
                <p className="font-display text-base font-semibold text-ink">{p.name}</p>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-display text-2xl font-bold text-ink">{p.priceLabel}</span>
                  <span className="text-xs text-faint">/mo</span>
                </div>
              </div>
              <button type="button" onClick={() => setOpen(p)} title="Plan details" className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-ink">
                <Pencil className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs font-medium text-brand-light">{p.credits.toLocaleString("en-IN")} credits{p.days ? " / mo" : ""}</p>
            <ul className="mt-3 flex-1 space-y-1.5">
              {(FEATURES[p.id] || []).map((f) => (
                <li key={f} className="flex items-center gap-1.5 text-xs text-ink-soft"><Check className="h-3.5 w-3.5 text-success" /> {f}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div>
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wider text-faint">Credit packs</h2>
        <p className="mb-4 text-xs text-muted">Not on sale yet — checkout only sells subscriptions today. Until packs launch, add credits to a user from Users → Edit.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {packs.map((pack) => (
            <div key={pack.credits} className="card flex items-center justify-between p-5 opacity-70">
              <div>
                <p className="font-display text-lg font-bold text-ink">{pack.credits} <span className="text-sm font-normal text-muted">credits</span></p>
                <p className="text-xs text-faint">{pack.price}</p>
              </div>
              <span className="rounded bg-amber/15 px-1.5 py-0.5 text-[10px] font-medium text-amber">planned</span>
            </div>
          ))}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setOpen(null)} />
          <div className="relative w-full max-w-md rounded-2xl border border-line bg-elevated p-5 shadow-2xl">
            <button type="button" onClick={() => setOpen(null)} className="absolute right-4 top-4 text-faint hover:text-ink"><X className="h-4 w-4" /></button>
            <h3 className="font-display text-lg font-semibold text-ink">{open.name} plan</h3>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-faint">Plan id</dt><dd className="font-mono text-ink-soft">{open.id}</dd>
              <dt className="text-faint">Price</dt><dd className="text-ink-soft">{open.priceLabel} {open.price ? `(${open.price} paise)` : ""}</dd>
              <dt className="text-faint">Credits</dt><dd className="text-ink-soft">{open.credits.toLocaleString("en-IN")}</dd>
              <dt className="text-faint">Period</dt><dd className="text-ink-soft">{open.days ? `${open.days} days` : "—"}</dd>
            </dl>
            <p className="mt-4 rounded-lg border border-line bg-surface/50 p-3 text-xs text-muted">
              Prices and credit amounts are fixed in the server code (<span className="font-mono">src/lib/plans.ts</span>) so the checkout amount can’t be changed from the browser. Changing them needs a deploy. Runtime limits (daily cap, approval threshold, retries) are editable in Settings.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/admin/users" className="rounded-xl bg-gradient-to-r from-brand-light to-indigo px-4 py-2 text-sm font-semibold text-white">Give credits / change a user’s plan</Link>
              <Link href="/admin/settings" className="rounded-xl border border-line bg-surface px-4 py-2 text-sm text-ink-soft hover:border-brand/40">Platform settings</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
