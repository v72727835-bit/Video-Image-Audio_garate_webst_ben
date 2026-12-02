"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UserSquare2, Upload, Loader2, Wand2, AlertCircle, Mic, Clapperboard } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setCredits } from "@/store/slices/authSlice";
import type { Generation } from "@/store/slices/studioSlice";
import { cn } from "@/lib/cn";

interface Asset { id: string; name: string; url: string }
interface Clone { id: string; name: string; status: string }
const RES = ["480p", "720p", "1080p"];
const narrationSeconds = (t: string) => Math.max(2, Math.ceil(t.trim().split(/\s+/).filter(Boolean).length / 2.5));

export function ActorStudio() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const fileRef = useRef<HTMLInputElement>(null);

  const [avatars, setAvatars] = useState<Asset[]>([]);
  const [selected, setSelected] = useState("");
  const [clones, setClones] = useState<Clone[]>([]);
  const [cloneId, setCloneId] = useState("");
  const [script, setScript] = useState("");
  const [resolution, setResolution] = useState("720p");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Generation | null>(null);
  const [quote, setQuote] = useState<{ credits: number; demo: boolean } | null>(null);

  const load = useCallback(async () => {
    const [a, c] = await Promise.all([fetch("/api/assets?kind=reference"), fetch("/api/clone")]);
    if (a.ok) {
      const d = await a.json();
      setAvatars(d.items);
      setSelected((s) => s || d.items[0]?.id || "");
    }
    if (c.ok) setClones((await c.json()).items.filter((x: Clone) => x.status === "active"));
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const units = narrationSeconds(script || "x");
    fetch(`/api/estimate?task=avatar&units=${units}`)
      .then((r) => r.json())
      .then((d) => setQuote(d.credits != null ? d : null))
      .catch(() => undefined);
  }, [script, user?.plan]);

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "reference");
      fd.append("name", file.name.replace(/\.[^.]+$/, ""));
      fd.append("source", "owned");
      fd.append("consent", "true");
      const r = await fetch("/api/assets", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Upload failed");
      await load();
      setSelected(d.asset.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const canGo = !busy && selected && script.trim().length >= 3;

  async function generate() {
    if (!canGo) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await fetch("/api/studio/actor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarAssetId: selected, script, cloneId: cloneId || undefined, resolution, idempotencyKey: crypto.randomUUID() }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Generation failed");
      dispatch(setCredits(d.credits));
      setResult(d.generation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">AI Actor Studio</h1>
        <p className="mt-1.5 text-sm text-muted">Pick a presenter image, write a script, and get a lip-synced talking video.</p>
      </div>

      {/* Avatar picker */}
      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-ink">1. Choose a presenter</p>
          <button onClick={() => fileRef.current?.click()} disabled={uploading} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-ink-soft hover:border-brand/40">
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Upload face
          </button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={onUpload} className="hidden" />
        </div>
        {avatars.length === 0 ? (
          <button onClick={() => fileRef.current?.click()} className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line py-10 text-sm text-muted hover:border-brand/40">
            <UserSquare2 className="h-7 w-7 text-faint" /> Upload a clear front-facing photo of your presenter
          </button>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
            {avatars.map((a) => (
              <button key={a.id} onClick={() => setSelected(a.id)} className={cn("block aspect-square w-full overflow-hidden rounded-xl border-2", selected === a.id ? "border-brand" : "border-transparent hover:border-line")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-muted">Use a photo you have the right to animate. Cloning a real person needs their consent.</p>
      </div>

      {/* Script + voice */}
      <div className="card p-5">
        <p className="mb-3 text-sm font-semibold text-ink">2. Script &amp; voice</p>
        <textarea
          value={script}
          onChange={(e) => setScript(e.target.value)}
          rows={4}
          maxLength={1500}
          placeholder="What should your presenter say?"
          className="w-full resize-none rounded-xl border border-line bg-base/60 p-4 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
        />
        <div className="mt-4 flex flex-wrap items-end gap-5">
          <div>
            <p className="mb-1.5 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-faint"><Mic className="h-3 w-3" /> Voice</p>
            <select value={cloneId} onChange={(e) => setCloneId(e.target.value)} className="rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50">
              <option value="" className="bg-base">Default voice</option>
              {clones.map((c) => <option key={c.id} value={c.id} className="bg-base">My clone · {c.name}</option>)}
            </select>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-faint">Resolution</p>
            <div className="flex gap-1.5">
              {RES.map((r) => (
                <button key={r} onClick={() => setResolution(r)} className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium", resolution === r ? "border-brand/50 bg-brand/15 text-brand-light" : "border-line text-muted")}>{r}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted">
            Cost <span className="font-semibold text-ink-soft">{quote ? `${quote.credits} cr` : "—"}</span>
            {quote?.demo && <span className="ml-1.5 text-accent">· demo engine</span>}
          </span>
          <button onClick={generate} disabled={!canGo} className="btn-sheen inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-medium text-white disabled:opacity-50">
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Generating…</> : <><Wand2 className="h-4 w-4" /> Generate talking video</>}
          </button>
        </div>
        {error && <p className="mt-4 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
        {user && <p className="mt-3 text-xs text-faint">Balance: {user.credits.toLocaleString()} credits · talking video needs an ElevenLabs Pro plan</p>}
      </div>

      {result && (
        <div className="card p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><Clapperboard className="h-4 w-4 text-brand-light" /> Result {result.mock && <span className="text-accent">· demo</span>}</p>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video src={`${result.outputs[0]}#t=0.1`} controls playsInline className="w-full max-w-sm rounded-xl bg-black" />
          <p className="mt-3 text-xs text-faint">Saved to My Creations · {result.creditsUsed ?? 0} credits</p>
        </div>
      )}
    </div>
  );
}
