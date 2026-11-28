"use client";

import { useCallback, useEffect, useState } from "react";
import { Power, Pencil, RotateCcw, AlertTriangle, Info } from "lucide-react";
import { PageHead, Spinner, Pill, Modal, Field, inputCls, PrimaryBtn, GhostBtn, when } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

interface M {
  key: string; provider: string; name: string; task: string; tier: string; unit: string;
  creditsPerUnit: number; minPlan: string; priority: number; enabled: boolean; killReason: string;
  notes: string; requiresKey: string; keyConfigured: boolean; cooling: boolean; calls: number;
  failures: number; failureRate: number; avgLatencyMs: number; lastError: string; lastErrorAt: string | null;
  priceUpdatedAt: string | null; state: "live" | "demo" | "killed" | "cooling" | "needs_key";
}

const stateTone: Record<string, "green" | "amber" | "red" | "violet" | "gray"> = {
  live: "green", demo: "violet", killed: "red", cooling: "amber", needs_key: "gray",
};
const stateLabel: Record<string, string> = {
  live: "Live", demo: "Demo engine", killed: "Killed", cooling: "Cooling down", needs_key: "Needs API key",
};

export default function ModelsPage() {
  const [items, setItems] = useState<M[]>([]);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<{ m: M; kill?: boolean } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/models");
    const d = await r.json();
    setItems(d.items || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function resetBreaker(m: M) {
    const reason = window.prompt(`Reset the circuit breaker for ${m.name}? Why?`);
    if (!reason) return;
    await fetch(`/api/admin/models/${m.key}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resetBreaker: true, reason }) });
    load();
  }

  return (
    <div className="space-y-6">
      <PageHead title="Models & kill switch" desc="Control which models run, what they cost and who can use them — no deploy needed. Every change is audited with a reason." />

      <div className="card flex items-start gap-2 p-4 text-xs text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
        <span>
          <b className="text-ink-soft">Demo engines</b> only run while no real provider key is set. If a real model is killed or cooling down,
          users see &ldquo;temporarily unavailable&rdquo; — they are never silently given placeholder output. After 5 failures in a row a model
          cools down for 5 minutes automatically.
        </span>
      </div>

      {loading ? <Spinner /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((m) => (
            <div key={m.key} className={cn("card p-5", m.state === "killed" && "border-danger/30")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-display text-base font-semibold text-ink">{m.name}</p>
                  <p className="text-xs text-faint">{m.key} · {m.task}</p>
                </div>
                <Pill tone={stateTone[m.state]}>{stateLabel[m.state]}</Pill>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <Stat label="Rate" value={`${m.creditsPerUnit} cr/${m.unit === "image" ? "img" : "s"}`} />
                <Stat label="Min plan" value={m.minPlan} cap />
                <Stat label="Priority" value={String(m.priority)} />
                <Stat label="Calls" value={m.calls.toLocaleString()} />
                <Stat label="Failure rate" value={`${m.failureRate}%`} warn={m.failureRate > 10} />
                <Stat label="Avg latency" value={m.avgLatencyMs ? `${(m.avgLatencyMs / 1000).toFixed(1)}s` : "—"} />
              </div>

              <p className="mt-3 text-[11px] text-faint">
                Price last changed {when(m.priceUpdatedAt)}
                {m.requiresKey && !m.keyConfigured && <> · needs <code className="text-ink-soft">{m.requiresKey}</code></>}
              </p>
              {m.state === "killed" && m.killReason && (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Killed: {m.killReason}
                </p>
              )}
              {m.lastError && (
                <p className="mt-2 truncate text-[11px] text-faint" title={m.lastError}>
                  Last error ({when(m.lastErrorAt)}): {m.lastError}
                </p>
              )}
              {m.notes && <p className="mt-2 text-[11px] text-faint">{m.notes}</p>}

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => setEdit({ m, kill: m.enabled })}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                    m.enabled ? "border border-danger/40 text-danger hover:bg-danger/10" : "bg-teal/15 text-teal hover:bg-teal/25"
                  )}
                >
                  <Power className="h-3.5 w-3.5" /> {m.enabled ? "Kill switch" : "Re-enable"}
                </button>
                <GhostBtn onClick={() => setEdit({ m })} className="!px-3.5 !py-1.5 text-xs"><Pencil className="h-3.5 w-3.5" /> Edit rate & access</GhostBtn>
                {m.cooling && <GhostBtn onClick={() => resetBreaker(m)} className="!px-3.5 !py-1.5 text-xs"><RotateCcw className="h-3.5 w-3.5" /> Reset breaker</GhostBtn>}
              </div>
            </div>
          ))}
        </div>
      )}

      {edit && <EditModal m={edit.m} kill={edit.kill} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function Stat({ label, value, cap, warn }: { label: string; value: string; cap?: boolean; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-line bg-base/40 px-2 py-2">
      <p className="text-[10px] uppercase tracking-wider text-faint">{label}</p>
      <p className={cn("mt-0.5 text-sm font-semibold", warn ? "text-danger" : "text-ink-soft", cap && "capitalize")}>{value}</p>
    </div>
  );
}

function EditModal({ m, kill, onClose, onSaved }: { m: M; kill?: boolean; onClose: () => void; onSaved: () => void }) {
  const [rate, setRate] = useState(String(m.creditsPerUnit));
  const [plan, setPlan] = useState(m.minPlan);
  const [priority, setPriority] = useState(String(m.priority));
  const [enabled, setEnabled] = useState(kill ? false : m.enabled);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/admin/models/${m.key}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled, creditsPerUnit: Number(rate), minPlan: plan, priority: Number(priority), reason }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) return setError(d.error || "Failed");
    onSaved();
  }

  return (
    <Modal onClose={onClose}>
      <h3 className="font-display text-lg font-semibold text-ink">{kill ? "Kill" : "Edit"} {m.name}</h3>
      <p className="text-xs text-muted">Changes apply immediately and are written to the audit log.</p>
      <div className="mt-5 space-y-4">
        <Field label="Status">
          <div className="flex gap-2">
            {[{ v: true, l: "Enabled" }, { v: false, l: "Killed" }].map((o) => (
              <button key={String(o.v)} onClick={() => setEnabled(o.v)} className={cn("flex-1 rounded-xl border px-3 py-2 text-sm", enabled === o.v ? (o.v ? "border-teal/50 bg-teal/10 text-teal" : "border-danger/50 bg-danger/10 text-danger") : "border-line text-muted")}>{o.l}</button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Credits per ${m.unit}`}><input type="number" step="0.1" min="0" className={inputCls} value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          <Field label="Priority" hint="Lower runs first"><input type="number" className={inputCls} value={priority} onChange={(e) => setPriority(e.target.value)} /></Field>
        </div>
        <Field label="Lowest plan allowed">
          <select className={cn(inputCls, "capitalize")} value={plan} onChange={(e) => setPlan(e.target.value)}>
            {["free", "starter", "premium", "business"].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Reason (required)" hint="Shown in the audit log, e.g. “Provider raised prices” or “Failing for 20 minutes”.">
          <textarea rows={2} className={cn(inputCls, "resize-none")} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <GhostBtn onClick={onClose}>Cancel</GhostBtn>
        <PrimaryBtn onClick={save} loading={saving} disabled={reason.trim().length < 3}>Save change</PrimaryBtn>
      </div>
    </Modal>
  );
}
