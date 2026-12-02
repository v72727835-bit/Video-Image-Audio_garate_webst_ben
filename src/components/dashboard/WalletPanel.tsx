"use client";

import { useCallback, useEffect, useState } from "react";
import { Wallet, Loader2, PiggyBank, Check, ArrowDownRight, ArrowUpRight, Receipt } from "lucide-react";
import { cn } from "@/lib/cn";

interface Summary {
  available: number;
  reservedNow: number;
  granted: number;
  purchased: number;
  returned: number;
  consumed: number;
  monthSpent: number;
  monthlyBudget: number;
  planAllowance: number;
  inrPerCredit: number;
}
interface Tx {
  id: string;
  type: string;
  label: string;
  credits: number;
  balanceAfter: number;
  reason: string;
  project: string;
  createdAt?: string;
}

const POSITIVE = new Set(["grant", "purchase", "opening", "release", "refund"]);

export function WalletPanel() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tx, setTx] = useState<Tx[]>([]);
  const [loading, setLoading] = useState(true);
  const [budget, setBudget] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/wallet");
    if (r.ok) {
      const d = await r.json();
      setSummary(d.summary);
      setTx(d.transactions);
      setBudget(d.summary.monthlyBudget ? String(d.summary.monthlyBudget) : "");
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function saveBudget() {
    setSavingBudget(true);
    await fetch("/api/wallet/budget", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monthlyBudget: Number(budget) || 0 }),
    });
    await load();
    setSavingBudget(false);
  }

  if (loading) {
    return (
      <div className="card flex h-32 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-light" />
      </div>
    );
  }
  if (!summary) return null;

  const inr = (c: number) => `₹${(c * summary.inrPerCredit).toFixed(0)}`;
  const budgetPct = summary.monthlyBudget > 0 ? Math.min(100, (summary.monthSpent / summary.monthlyBudget) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Wallet hero */}
      <div className="card overflow-hidden p-0">
        <div className="relative border-b border-line bg-gradient-to-br from-brand/15 to-indigo/5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-light">
                <Wallet className="h-4 w-4" /> Credit Wallet
              </p>
              <p className="mt-1 font-display text-4xl font-bold text-ink">{summary.available.toLocaleString()}</p>
              <p className="mt-1 text-xs text-muted">≈ {inr(summary.available)} value</p>
            </div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
              <Stat label="Held now" value={summary.reservedNow} tone="amber" />
              <Stat label="Used (all time)" value={summary.consumed} tone="ink" />
              <Stat label="Returned" value={summary.returned} tone="teal" />
              <Stat label="Purchased" value={summary.purchased} tone="ink" />
            </div>
          </div>
        </div>

        {/* Monthly budget */}
        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <PiggyBank className="h-4 w-4 text-brand-light" /> Monthly budget
            </p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="No limit"
                className="w-32 rounded-lg border border-line bg-base/60 px-3 py-1.5 text-sm text-ink outline-none focus:border-brand/50"
              />
              <span className="text-xs text-muted">credits/mo</span>
              <button
                onClick={saveBudget}
                disabled={savingBudget}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand/20 px-3 text-xs font-medium text-brand-light hover:bg-brand/30"
              >
                {savingBudget ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Save
              </button>
            </div>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-base">
            <div
              className={cn("h-full rounded-full", budgetPct > 90 ? "bg-danger" : "bg-gradient-to-r from-brand-light to-indigo")}
              style={{ width: `${summary.monthlyBudget > 0 ? budgetPct : Math.min(100, (summary.monthSpent / Math.max(1, summary.planAllowance)) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            Spent this month: <span className="font-semibold text-ink-soft">{summary.monthSpent.toLocaleString()}</span>
            {summary.monthlyBudget > 0 ? ` / ${summary.monthlyBudget.toLocaleString()} budget` : ` · plan allowance ${summary.planAllowance.toLocaleString()}`}
            . A budget blocks new jobs once reached.
          </p>
        </div>
      </div>

      {/* Transactions */}
      <div className="card p-0">
        <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
          <Receipt className="h-4 w-4 text-brand-light" />
          <p className="text-sm font-semibold text-ink">Transactions</p>
        </div>
        {tx.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">No transactions yet.</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {tx.map((t) => {
              const pos = POSITIVE.has(t.type) || t.credits > 0;
              return (
                <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                  <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", pos ? "bg-teal/15 text-teal" : "bg-white/5 text-muted")}>
                    {pos ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink-soft">
                      {t.label}
                      {t.project && <span className="text-muted"> · {t.project}</span>}
                    </p>
                    {t.reason && <p className="text-xs italic text-faint">{t.reason}</p>}
                  </div>
                  <div className="text-right">
                    <p className={cn("text-sm font-semibold", pos ? "text-teal" : "text-ink")}>
                      {t.credits > 0 ? "+" : ""}{t.credits}
                    </p>
                    <p className="text-[11px] text-faint">bal {t.balanceAfter}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "amber" | "teal" | "ink" }) {
  const c = tone === "amber" ? "text-amber" : tone === "teal" ? "text-teal" : "text-ink";
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-faint">{label}</p>
      <p className={cn("font-display text-lg font-bold", c)}>{value.toLocaleString()}</p>
    </div>
  );
}
