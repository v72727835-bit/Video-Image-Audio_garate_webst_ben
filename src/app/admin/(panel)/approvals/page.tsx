"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X, Play, Clock } from "lucide-react";
import { PageHead, Spinner, Empty, Pill, Modal, PrimaryBtn, GhostBtn, inputCls, when } from "@/components/admin/ui";

interface Item {
  id: string; title: string; user: { email: string; name: string } | null; status: string;
  requestedAt: string; decidedAt: string; decidedBy: string; note: string; duration: number; mock: boolean; version: number; hasVideo: boolean;
}

export default function ApprovalsPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [review, setReview] = useState<Item | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/approvals");
    const d = await r.json();
    setItems(d.items || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function decide(action: "approve" | "reject") {
    if (!review) return;
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/admin/approvals/${review.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note }) });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) return setError(d.error || "Failed");
    setReview(null);
    setNote("");
    load();
  }

  const pending = items.filter((i) => i.status === "requested");
  const decided = items.filter((i) => i.status !== "requested");

  return (
    <div className="space-y-6">
      <PageHead title="Publish approvals" desc="Videos only go public after a person on your team has watched them and approved." />
      {loading ? <Spinner /> : (
        <>
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Waiting for review ({pending.length})</h2>
            {pending.length === 0 ? <Empty>Nothing waiting. 🎉</Empty> : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pending.map((p) => (
                  <button key={p.id} onClick={() => { setReview(p); setNote(""); setError(null); }} className="card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-brand/40">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 font-medium text-ink">{p.title}</p>
                      <Pill tone="amber"><Clock className="h-3 w-3" /> review</Pill>
                    </div>
                    <p className="mt-2 truncate text-xs text-faint">{p.user?.email}</p>
                    <p className="mt-1 text-[11px] text-faint">{Math.round(p.duration)}s · v{p.version}{p.mock ? " · demo render" : ""} · requested {when(p.requestedAt)}</p>
                  </button>
                ))}
              </div>
            )}
          </section>

          {decided.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Decided</h2>
              <div className="card overflow-hidden p-0">
                <ul className="divide-y divide-line-soft">
                  {decided.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                      <Pill tone={p.status === "approved" ? "green" : "red"}>{p.status}</Pill>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-soft">{p.title}</span>
                      <span className="truncate text-[11px] text-faint">{p.user?.email} · by {p.decidedBy} · {when(p.decidedAt)}{p.note ? ` · “${p.note}”` : ""}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </>
      )}

      {review && (
        <Modal onClose={() => setReview(null)} wide>
          <h3 className="font-display text-lg font-semibold text-ink">{review.title}</h3>
          <p className="text-xs text-muted">{review.user?.email}</p>
          <div className="mt-4 overflow-hidden rounded-xl border border-line bg-black">
            {review.hasVideo ? (
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <video src={`/api/admin/projects/${review.id}/final#t=0.1`} controls playsInline preload="metadata" className="max-h-[360px] w-full object-contain" />
            ) : (
              <div className="flex h-40 items-center justify-center text-sm text-faint"><Play className="mr-2 h-4 w-4" /> No video to review</div>
            )}
          </div>
          <div className="mt-4">
            <label className="mb-1.5 block text-sm font-medium text-ink-soft">Note to the user (required if you reject)</label>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
          </div>
          {error && <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <GhostBtn onClick={() => decide("reject")} disabled={busy} className="!border-danger/40 !text-danger"><X className="h-4 w-4" /> Reject</GhostBtn>
            <PrimaryBtn onClick={() => decide("approve")} loading={busy}><Check className="h-4 w-4" /> Approve & allow sharing</PrimaryBtn>
          </div>
        </Modal>
      )}
    </div>
  );
}
