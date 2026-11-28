"use client";

import { useCallback, useEffect, useState } from "react";
import { Search, ShieldCheck, ShieldAlert } from "lucide-react";
import { PageHead, Spinner, Empty, Pill, PrimaryBtn, when } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

interface Row {
  id: string; user: { email: string } | null; type: string; credits: number; balanceAfter: number;
  reason: string; actor: string; createdAt: string;
}
interface Recon {
  checked: number; untouched: number; ok: boolean;
  mismatches: { id: string; email: string; ledger: number; balance: number; diff: number }[];
}

const typeTone: Record<string, "green" | "red" | "amber" | "violet" | "gray" | "cyan"> = {
  grant: "green", purchase: "green", release: "cyan", refund: "cyan", reserve: "amber", settle: "gray", adjust: "violet", opening: "gray",
};

export default function LedgerPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [summary, setSummary] = useState<{ type: string; entries: number; credits: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [recon, setRecon] = useState<Recon | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/ledger?type=${type}&q=${encodeURIComponent(q)}`);
    const d = await r.json();
    setItems(d.items || []);
    setSummary(d.summary || []);
    setLoading(false);
  }, [type, q]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function reconcile() {
    setChecking(true);
    const r = await fetch("/api/admin/ledger", { method: "POST" });
    setRecon(await r.json());
    setChecking(false);
  }

  return (
    <div className="space-y-6">
      <PageHead title="Credit ledger" desc="Append-only history of every credit that moved. Rows can't be edited or deleted.">
        <PrimaryBtn onClick={reconcile} loading={checking}><ShieldCheck className="h-4 w-4" /> Reconcile balances</PrimaryBtn>
      </PageHead>

      {recon && (
        <div className={cn("flex items-start gap-3 rounded-2xl border p-4", recon.ok ? "border-teal/30 bg-teal/10" : "border-danger/30 bg-danger/10")}>
          {recon.ok ? <ShieldCheck className="mt-0.5 h-5 w-5 text-teal" /> : <ShieldAlert className="mt-0.5 h-5 w-5 text-danger" />}
          <div className="text-sm">
            <p className={cn("font-semibold", recon.ok ? "text-teal" : "text-danger")}>
              {recon.ok ? "Every balance matches its ledger" : `${recon.mismatches.length} account(s) don't match`}
            </p>
            <p className="text-ink-soft">{recon.checked} accounts checked{recon.untouched ? ` · ${recon.untouched} with no credit activity yet` : ""}.</p>
            {recon.mismatches.map((m) => (
              <p key={m.id} className="mt-1 text-xs text-danger">{m.email}: balance {m.balance} vs ledger {m.ledger} (off by {m.diff})</p>
            ))}
          </div>
        </div>
      )}

      {summary.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {summary.map((s) => (
            <div key={s.type} className="card p-3 text-center">
              <p className="text-[10px] uppercase tracking-wider text-faint">{s.type}</p>
              <p className="font-display text-lg font-bold text-ink">{s.entries}</p>
              <p className="text-[11px] text-muted">{s.credits > 0 ? "+" : ""}{s.credits.toLocaleString()} cr</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by user email…" className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50" />
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1">
          {["all", "reserve", "settle", "release", "refund", "purchase", "grant", "adjust"].map((t) => (
            <button key={t} onClick={() => setType(t)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-medium capitalize", type === t ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "text-muted hover:text-ink")}>{t}</button>
          ))}
        </div>
      </div>

      {loading ? <Spinner /> : items.length === 0 ? <Empty>No ledger entries match.</Empty> : (
        <div className="card overflow-hidden p-0">
          <ul className="divide-y divide-line-soft">
            {items.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:flex-nowrap">
                <Pill tone={typeTone[r.type] || "gray"} className="w-[72px] justify-center">{r.type}</Pill>
                <span className={cn("w-16 shrink-0 text-right font-display text-sm font-bold", r.credits > 0 ? "text-teal" : r.credits < 0 ? "text-amber" : "text-faint")}>
                  {r.credits > 0 ? "+" : ""}{r.credits}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-ink-soft">{r.reason || "—"}</p>
                  <p className="truncate text-[11px] text-faint">{r.user?.email || "(deleted account)"} · by {r.actor}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-ink-soft">balance {r.balanceAfter}</p>
                  <p className="text-[11px] text-faint">{when(r.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
