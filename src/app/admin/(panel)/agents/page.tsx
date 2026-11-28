"use client";

import { useCallback, useEffect, useState } from "react";
import { Upload, Info } from "lucide-react";
import { PageHead, Spinner, Pill, PrimaryBtn, inputCls, when } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

interface Role {
  key: string; name: string; group: string; service: string; status: string; note: string;
  runs: number; errors: number; skipped: number; avgMs: number; lastRun: string | null;
}
interface BP { name: string; group: string; status: string; service: string; note: string; matchedKey: string | null }
interface Run { id: string; role: string; service: string; action: string; status: string; detail: string; project: string | null; durationMs: number; createdAt: string }
interface Summary { total: number; production: number; growth: number; operational: number; shared: number; partial: number; notImplemented: number }

const tone: Record<string, "green" | "violet" | "amber" | "red"> = { operational: "green", shared: "violet", partial: "amber", not_implemented: "red" };
const label: Record<string, string> = { operational: "Dedicated", shared: "Shared service", partial: "Partial", not_implemented: "Not implemented" };

export default function AgentsPage() {
  const [registry, setRegistry] = useState<Role[]>([]);
  const [blueprint, setBlueprint] = useState<BP[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [recent, setRecent] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/agents");
    const d = await r.json();
    setRegistry(d.registry || []);
    setBlueprint(d.blueprint || []);
    setSummary(d.summary || null);
    setRecent(d.recent || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function importRoles() {
    setSaving(true);
    setMsg(null);
    const r = await fetch("/api/admin/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const d = await r.json();
    setSaving(false);
    setMsg(r.ok ? `Imported ${d.count} roles.` : d.error);
    if (r.ok) { setText(""); load(); }
  }

  if (loading) return <Spinner />;
  const impl = registry.filter((r) => r.runs > 0).length;

  return (
    <div className="space-y-6">
      <PageHead title="Agent roles" desc="Which logical roles exist in the codebase, which service performs them, and a log of every task they ran." />

      <div className="card flex items-start gap-2 p-4 text-xs text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
        <span>
          The blueprint defines <b className="text-ink-soft">60 logical roles (45 production + 15 growth)</b>. This codebase implements{" "}
          <b className="text-ink-soft">{registry.length}</b> production roles, several combined into shared services. Paste the official list
          below and every blueprint role is mapped to a service — anything without one is shown as <b className="text-danger">not implemented</b>.
        </span>
      </div>

      {summary && summary.total > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Box label="Blueprint roles" value={summary.total} sub={`${summary.production} production · ${summary.growth} growth`} />
          <Box label="Dedicated" value={summary.operational} tone="text-teal" />
          <Box label="Shared service" value={summary.shared} tone="text-brand-light" />
          <Box label="Partial" value={summary.partial} tone="text-amber" />
          <Box label="Not implemented" value={summary.notImplemented} tone="text-danger" />
        </div>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Implemented roles ({registry.length}) · {impl} have run</h2>
        <div className="grid gap-3 lg:grid-cols-2">
          {registry.map((r) => (
            <div key={r.key} className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{r.name}</p>
                  <p className="truncate text-[11px] text-faint">{r.service}</p>
                </div>
                <Pill tone={tone[r.status]}>{label[r.status]}</Pill>
              </div>
              <p className="mt-2 text-xs text-muted">{r.note}</p>
              <p className="mt-2 text-[11px] text-faint">
                {r.runs.toLocaleString()} runs{r.errors ? ` · ${r.errors} errors` : ""}{r.skipped ? ` · ${r.skipped} skipped` : ""}
                {r.avgMs ? ` · avg ${r.avgMs}ms` : ""} · last {when(r.lastRun)}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="font-display text-base font-semibold text-ink">Import the blueprint&apos;s role list</h2>
        <p className="text-xs text-muted">
          One role per line: <code className="text-ink-soft">Role name | production or growth | optional service key</code>. Use the third column to say a role is
          combined into one of our shared services (keys: {registry.map((r) => r.key).slice(0, 4).join(", ")}…). A JSON array of{" "}
          <code className="text-ink-soft">{"{name, group, mapsTo}"}</code> also works.
        </p>
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Script Writer | production\nTrend Researcher | growth\nSEO Analyst | growth"} className={cn(inputCls, "font-mono text-xs")} />
        <div className="flex items-center gap-3">
          <PrimaryBtn onClick={importRoles} loading={saving} disabled={!text.trim()}><Upload className="h-4 w-4" /> Import & map</PrimaryBtn>
          {msg && <span className="text-xs text-muted">{msg}</span>}
        </div>
      </section>

      {blueprint.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Blueprint mapping</h2>
          <div className="card overflow-hidden p-0">
            <ul className="divide-y divide-line-soft">
              {blueprint.map((b, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
                  <span className="w-48 max-w-full truncate text-sm text-ink-soft">{b.name}</span>
                  <Pill tone={b.group === "growth" ? "cyan" as never : "gray"}>{b.group}</Pill>
                  <Pill tone={tone[b.status]}>{label[b.status]}</Pill>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-faint">{b.service || b.note}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Execution log</h2>
        {recent.length === 0 ? (
          <div className="card px-6 py-10 text-center text-sm text-muted">Nothing has run yet. Render a project and every step appears here.</div>
        ) : (
          <div className="card overflow-hidden p-0">
            <ul className="divide-y divide-line-soft">
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
                  <Pill tone={r.status === "ok" ? "green" : r.status === "skipped" ? "amber" : "red"} className="w-14 justify-center">{r.status}</Pill>
                  <span className="w-44 max-w-full truncate text-sm font-medium text-ink">{r.role}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-ink-soft">{r.action}{r.detail ? ` — ${r.detail}` : ""}</span>
                  <span className="text-[11px] text-faint">{r.durationMs ? `${r.durationMs}ms · ` : ""}{when(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

function Box({ label, value, sub, tone }: { label: string; value: number; sub?: string; tone?: string }) {
  return (
    <div className="card p-4">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={cn("font-display text-2xl font-bold", tone || "text-ink")}>{value}</p>
      {sub && <p className="text-[10px] text-faint">{sub}</p>}
    </div>
  );
}
