"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Users, Upload, Loader2, Mic, ShieldCheck, Trash2, AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/cn";

interface Clone {
  id: string;
  name: string;
  status: "active" | "revoked";
  sampleCount: number;
  consentBy: string;
  createdAt?: string;
  revokedAt?: string | null;
}

const CONSENT_TEXT =
  "I confirm I am the owner of this voice, or I have the explicit permission of the person whose voice this is, to create and use an AI clone of it. I understand I can revoke it at any time.";

export default function ClonePage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [clones, setClones] = useState<Clone[]>([]);
  const [name, setName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [consent, setConsent] = useState(false);
  const [consentBy, setConsentBy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/clone");
    if (r.ok) setClones((await r.json()).items);
  }, []);
  useEffect(() => { load(); }, [load]);

  const canCreate = !busy && name.trim().length >= 2 && files.length > 0 && consent && consentBy.trim().length >= 2;

  async function create() {
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const fd = new FormData();
      fd.append("name", name);
      fd.append("consent", "true");
      fd.append("consentByName", consentBy);
      files.forEach((f) => fd.append("files", f));
      const r = await fetch("/api/clone", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not create the clone");
      setOk(`Voice clone "${d.clone.name}" created. Use it in Voice & Music.`);
      setName(""); setFiles([]); setConsent(false); setConsentBy("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    await fetch(`/api/clone/${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">AI Clone Studio</h1>
        <p className="mt-1.5 text-sm text-muted">Clone a voice with recorded consent, and revoke it any time.</p>
      </div>

      <div className="card p-5">
        <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink"><Mic className="h-4 w-4 text-brand-light" /> Create a voice clone</p>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">Voice name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Brand narrator (Priya)" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
          </div>

          <div>
            <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">Voice samples (clear speech, 30s–2min total)</label>
            <button onClick={() => fileRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line py-6 text-sm text-muted hover:border-brand/40">
              <Upload className="h-4 w-4" /> {files.length ? `${files.length} file(s) selected` : "Upload audio samples (MP3, WAV, M4A)"}
            </button>
            <input ref={fileRef} type="file" multiple accept="audio/*" onChange={(e) => setFiles(Array.from(e.target.files || []))} className="hidden" />
          </div>

          {/* Consent gate */}
          <div className="rounded-xl border border-amber/30 bg-amber/5 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber"><ShieldCheck className="h-4 w-4" /> Consent is required</p>
            <p className="mt-2 text-xs text-ink-soft">{CONSENT_TEXT}</p>
            <label className="mt-3 flex items-start gap-2 text-sm text-ink-soft">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
              I agree to the statement above.
            </label>
            <input value={consentBy} onChange={(e) => setConsentBy(e.target.value)} placeholder="Full name of the person who authorized this voice" className="mt-3 w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
          </div>

          {error && <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
          {ok && <p className="flex items-center gap-2 rounded-lg border border-teal/30 bg-teal/10 px-3 py-2 text-sm text-teal"><CheckCircle2 className="h-4 w-4 shrink-0" /> {ok}</p>}

          <button onClick={create} disabled={!canCreate} className="btn-sheen inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-medium text-white disabled:opacity-50">
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Cloning…</> : <><Users className="h-4 w-4" /> Create voice clone</>}
          </button>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Your voice clones</h2>
        {clones.length === 0 ? (
          <div className="card px-6 py-10 text-center text-sm text-muted">No voice clones yet.</div>
        ) : (
          <div className="card p-0">
            <ul className="divide-y divide-line-soft">
              {clones.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-5 py-3.5">
                  <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg", c.status === "active" ? "bg-teal/15 text-teal" : "bg-white/5 text-muted")}>
                    {c.status === "active" ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{c.name}</p>
                    <p className="text-xs text-faint">
                      {c.sampleCount} sample(s) · consent by {c.consentBy}
                      {c.status === "revoked" && c.revokedAt ? ` · revoked ${new Date(c.revokedAt).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                  {c.status === "active" && (
                    <button onClick={() => revoke(c.id)} className="inline-flex items-center gap-1 rounded-lg border border-danger/30 px-3 py-1.5 text-xs text-danger hover:bg-danger/10">
                      <Trash2 className="h-3.5 w-3.5" /> Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
