"use client";

import { useEffect, useState } from "react";
import {
  Loader2, LogIn, UserCog, UserX, Trash2, KeyRound, ShieldPlus, Activity as ActivityIcon, Cpu, Settings, FileText, BadgeCheck, Database, Bot,
} from "lucide-react";

interface Change { field: string; old: unknown; new: unknown }
interface Log {
  id: string; actor: string; action: string; target: string; reason?: string;
  meta?: { changes?: (string | Change)[] }; createdAt?: string;
}

function iconFor(action: string) {
  if (action.includes("login")) return { Icon: LogIn, tone: "#2dd4bf" };
  if (action.startsWith("user.delete") || action.startsWith("admin.delete")) return { Icon: UserX, tone: "#fb7185" };
  if (action.startsWith("content.delete")) return { Icon: Trash2, tone: "#fb7185" };
  if (action.startsWith("apikey")) return { Icon: KeyRound, tone: "#fbbf24" };
  if (action.startsWith("admin.create")) return { Icon: ShieldPlus, tone: "#8b5cf6" };
  if (action.startsWith("model.")) return { Icon: Cpu, tone: "#22d3ee" };
  if (action.startsWith("settings.")) return { Icon: Settings, tone: "#a78bfa" };
  if (action.startsWith("page.")) return { Icon: FileText, tone: "#22d3ee" };
  if (action.startsWith("publish.")) return { Icon: BadgeCheck, tone: "#2dd4bf" };
  if (action.startsWith("backup") || action.startsWith("ledger") || action.startsWith("jobs")) return { Icon: Database, tone: "#fbbf24" };
  if (action.startsWith("agents") || action.startsWith("selftest")) return { Icon: Bot, tone: "#a78bfa" };
  if (action.startsWith("user.") || action.startsWith("admin.")) return { Icon: UserCog, tone: "#22d3ee" };
  return { Icon: ActivityIcon, tone: "#a78bfa" };
}

const label: Record<string, string> = {
  "admin.login": "signed in", "user.update": "updated user", "user.delete": "deleted user",
  "content.delete": "removed content", "apikey.update": "updated API key", "admin.create": "created admin",
  "admin.update": "updated admin", "admin.delete": "deleted admin", "model.update": "changed model",
  "settings.update": "changed platform controls", "page.update": "edited page", "publish.approve": "approved publishing",
  "publish.reject": "rejected publishing", "backup.export": "exported a backup", "ledger.reconcile": "reconciled the ledger",
  "jobs.recover": "recovered stale jobs", "agents.import": "imported blueprint roles", "selftest.run": "ran the compliance self-test",
};

const show = (v: unknown) => (typeof v === "boolean" ? (v ? "on" : "off") : v === "" || v === undefined || v === null ? "—" : String(v));

export default function ActivityPage() {
  const [items, setItems] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/activity").then((r) => r.json()).then((d) => setItems(d.items || [])).finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Activity log</h1>
        <p className="mt-1.5 text-sm text-muted">An append-only audit trail. Price, rate and limit changes show the old value, the new value, who changed it and why.</p>
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>
      ) : items.length === 0 ? (
        <div className="card px-6 py-14 text-center text-sm text-muted">No activity recorded yet.</div>
      ) : (
        <div className="card p-0">
          <ul className="divide-y divide-line-soft">
            {items.map((log) => {
              const { Icon, tone } = iconFor(log.action);
              const changes = (log.meta?.changes || []) as (string | Change)[];
              return (
                <li key={log.id} className="flex items-start gap-3 px-5 py-3.5">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `${tone}22`, color: tone }}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink-soft">
                      <span className="font-medium text-ink">{log.actor}</span> {label[log.action] || log.action}
                      {log.target && <span className="text-muted"> · {log.target}</span>}
                    </p>
                    {changes.length > 0 && (
                      <ul className="mt-1 space-y-0.5">
                        {changes.map((c, i) =>
                          typeof c === "string" ? (
                            <li key={i} className="text-xs text-faint">{c}</li>
                          ) : (
                            <li key={i} className="text-xs text-faint">
                              <span className="text-ink-soft">{c.field}</span>: <span className="text-danger/80 line-through">{show(c.old)}</span> → <span className="text-teal">{show(c.new)}</span>
                            </li>
                          )
                        )}
                      </ul>
                    )}
                    {log.reason && <p className="mt-1 text-xs italic text-muted">Reason: {log.reason}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-faint">
                    {log.createdAt ? new Date(log.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
