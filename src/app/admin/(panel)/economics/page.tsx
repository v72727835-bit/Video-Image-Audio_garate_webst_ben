"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IndianRupee, Receipt, Cpu, TrendingUp, Info } from "lucide-react";
import { PageHead, Spinner, Kpi, Pill, when } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

interface Data {
  assumptions: { gstPct: number; feePct: number; opex: number; revPerCredit: number };
  overview: { revenue: number; gst: number; gatewayFees: number; apiCost: number; opex: number; contribution: number; creditsIssued: number; creditsUsed: number; paidCount: number };
  plans: { plan: string; subscribers: number; payments: number; revenue: number; creditsIssued: number; creditsUsed: number; apiCost: number; contribution: number; marginPct: number | null }[];
  models: { key: string; name: string; task: string; jobs: number; failureRate: number; avgLatencyMs: number; creditsCharged: number; apiCost: number; estValue: number; estMargin: number; priceUpdatedAt: string | null }[];
}

const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

export default function EconomicsPage() {
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => { fetch("/api/admin/economics").then((r) => r.json()).then(setD); }, []);
  if (!d) return <Spinner />;
  const o = d.overview;
  const pos = o.contribution >= 0;

  return (
    <div className="space-y-6">
      <PageHead title="Economics" desc="Revenue, tax, gateway fees, provider spend and what is actually left — by plan and by model." />

      <div className="card flex items-start gap-2 p-4 text-xs text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
        <span>
          These are <b className="text-ink-soft">estimates</b>: GST is treated as included in plan prices ({d.assumptions.gstPct}%), the gateway fee is {d.assumptions.feePct}%,
          and provider cost per credit is configurable. Change the assumptions in <Link href="/admin/settings" className="text-brand-light underline">Settings</Link> and
          confirm tax treatment with your accountant. Real provider invoices should be reconciled against the job ledger.
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Revenue (gross)" value={inr(o.revenue)} sub={`${o.paidCount} paid transactions`} tone="#2dd4bf" icon={<IndianRupee className="h-5 w-5" />} />
        <Kpi label="Tax + gateway fees" value={inr(o.gst + o.gatewayFees)} sub={`GST ${inr(o.gst)} · fees ${inr(o.gatewayFees)}`} tone="#fbbf24" icon={<Receipt className="h-5 w-5" />} />
        <Kpi label="Provider (API) spend" value={inr(o.apiCost)} sub={`${o.creditsUsed.toLocaleString()} credits delivered`} tone="#22d3ee" icon={<Cpu className="h-5 w-5" />} />
        <Kpi label="Contribution" value={inr(o.contribution)} sub={o.opex ? `after ${inr(o.opex)} operating cost` : "before operating cost"} tone={pos ? "#2dd4bf" : "#f87171"} icon={<TrendingUp className="h-5 w-5" />} />
      </div>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Plan economics</h2>
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-faint">
                {["Plan", "Active subs", "Payments", "Revenue", "Credits issued", "Credits used", "API cost", "Contribution", "Margin"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-3 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {d.plans.map((p) => (
                <tr key={p.plan} className="border-b border-line-soft last:border-0">
                  <td className="px-4 py-3 font-medium capitalize text-ink">{p.plan}</td>
                  <td className="px-4 py-3 text-ink-soft">{p.subscribers}</td>
                  <td className="px-4 py-3 text-ink-soft">{p.payments}</td>
                  <td className="px-4 py-3 text-ink-soft">{inr(p.revenue)}</td>
                  <td className="px-4 py-3 text-ink-soft">{p.creditsIssued.toLocaleString()}</td>
                  <td className="px-4 py-3 text-ink-soft">{p.creditsUsed.toLocaleString()}</td>
                  <td className="px-4 py-3 text-ink-soft">{inr(p.apiCost)}</td>
                  <td className={cn("px-4 py-3 font-medium", p.contribution >= 0 ? "text-teal" : "text-danger")}>{inr(p.contribution)}</td>
                  <td className="px-4 py-3">{p.marginPct === null ? <span className="text-faint">—</span> : <Pill tone={p.marginPct >= 30 ? "green" : p.marginPct >= 0 ? "amber" : "red"}>{p.marginPct}%</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Model economics</h2>
        {d.models.length === 0 ? (
          <div className="card px-6 py-10 text-center text-sm text-muted">No jobs have run yet.</div>
        ) : (
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-faint">
                  {["Model", "Jobs", "Failure rate", "Latency", "Credits charged", "Our cost", "Est. value", "Est. margin", "Price updated"].map((h) => <th key={h} className="whitespace-nowrap px-4 py-3 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {d.models.map((m) => (
                  <tr key={m.key} className="border-b border-line-soft last:border-0">
                    <td className="px-4 py-3"><p className="font-medium text-ink">{m.name}</p><p className="text-[11px] text-faint">{m.task}</p></td>
                    <td className="px-4 py-3 text-ink-soft">{m.jobs}</td>
                    <td className="px-4 py-3"><Pill tone={m.failureRate > 10 ? "red" : m.failureRate > 3 ? "amber" : "green"}>{m.failureRate}%</Pill></td>
                    <td className="px-4 py-3 text-ink-soft">{m.avgLatencyMs ? (m.avgLatencyMs / 1000).toFixed(1) + "s" : "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{m.creditsCharged}</td>
                    <td className="px-4 py-3 text-ink-soft">{inr(m.apiCost)}</td>
                    <td className="px-4 py-3 text-ink-soft">{inr(m.estValue)}</td>
                    <td className={cn("px-4 py-3 font-medium", m.estMargin >= 0 ? "text-teal" : "text-danger")}>{inr(m.estMargin)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-faint">{when(m.priceUpdatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
