"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { PageHead, Spinner, PrimaryBtn, inputCls } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

interface S { key: string; label: string; desc: string; default: number; value: number }

const GROUPS: { title: string; keys: string[] }[] = [
  { title: "Spend & safety", keys: ["DAILY_CREDIT_CAP", "MAX_CONCURRENT_JOBS", "APPROVAL_THRESHOLD"] },
  { title: "Reliability", keys: ["MAX_RETRIES", "JOB_TIMEOUT_SEC"] },
  { title: "Economics (estimates)", keys: ["INR_PER_CREDIT", "GST_PCT", "GATEWAY_FEE_PCT", "MONTHLY_OPEX_INR"] },
  { title: "Master switches", keys: ["SIGNUPS_ENABLED", "GENERATION_ENABLED"] },
];

export default function SettingsPage() {
  const [items, setItems] = useState<S[]>([]);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    const r = await fetch("/api/admin/settings");
    const d = await r.json();
    setItems(d.items || []);
    setVals(Object.fromEntries((d.items || []).map((i: S) => [i.key, String(i.value)])));
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const dirty = items.filter((i) => String(i.value) !== vals[i.key]);

  async function save() {
    setSaving(true);
    setMsg(null);
    const values = Object.fromEntries(dirty.map((i) => [i.key, Number(vals[i.key])]));
    const r = await fetch("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values, reason }) });
    const d = await r.json();
    setSaving(false);
    if (!r.ok) return setMsg({ ok: false, text: d.error || "Failed" });
    setMsg({ ok: true, text: `${d.changes.length} setting(s) updated and written to the audit log.` });
    setReason("");
    load();
  }

  if (loading) return <Spinner />;
  const byKey = new Map(items.map((i) => [i.key, i]));

  return (
    <div className="space-y-6">
      <PageHead title="Platform controls" desc="Spending limits, retries and master switches. Changes apply within seconds, no deploy needed, and are audited." />

      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">{g.title}</h2>
          <div className="card divide-y divide-line p-0">
            {g.keys.map((k) => {
              const s = byKey.get(k);
              if (!s) return null;
              const isSwitch = k === "SIGNUPS_ENABLED" || k === "GENERATION_ENABLED";
              const changed = String(s.value) !== vals[k];
              return (
                <div key={k} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{s.label}</p>
                    <p className="text-xs text-muted">{s.desc}</p>
                    <p className="mt-0.5 text-[11px] text-faint">Default {s.default}</p>
                  </div>
                  {isSwitch ? (
                    <div className="flex gap-1.5">
                      {[{ v: "1", l: "On" }, { v: "0", l: "Off" }].map((o) => (
                        <button key={o.v} onClick={() => setVals((x) => ({ ...x, [k]: o.v }))} className={cn("rounded-xl border px-4 py-2 text-sm", vals[k] === o.v ? (o.v === "1" ? "border-teal/50 bg-teal/10 text-teal" : "border-danger/50 bg-danger/10 text-danger") : "border-line text-muted")}>{o.l}</button>
                      ))}
                    </div>
                  ) : (
                    <input type="number" min="0" step="any" value={vals[k] ?? ""} onChange={(e) => setVals((x) => ({ ...x, [k]: e.target.value }))} className={cn(inputCls, "sm:w-36", changed && "border-brand/60")} />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <div className="card sticky bottom-4 space-y-3 border-brand/30 p-5 shadow-2xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1.5 block text-sm font-medium text-ink-soft">Reason for the change {dirty.length > 0 && <span className="text-faint">({dirty.length} edited)</span>}</label>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Raised the daily cap for the beta group" className={inputCls} />
          </div>
          <PrimaryBtn onClick={save} loading={saving} disabled={dirty.length === 0 || reason.trim().length < 3}><Check className="h-4 w-4" /> Save changes</PrimaryBtn>
        </div>
        {msg && <p className={cn("text-sm", msg.ok ? "text-teal" : "text-danger")}>{msg.text}</p>}
      </div>
    </div>
  );
}
