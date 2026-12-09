"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Sparkles, Clock, MoreHorizontal, Wand2, Loader2, Trash2, UserSquare2, Video, Download, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface Asset { id: string; name: string; url: string; kind: string; createdAt?: string; width?: number; height?: number }

/** Characters = the presenter / actor photos you upload. Each one can be used in
 *  AI Actor Studio (talking videos) or animated in AI Video Studio. */
export default function CharactersPage() {
  const [items, setItems] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetch("/api/assets?kind=reference").catch(() => null);
    if (r?.ok) setItems((await r.json()).items || []);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function upload(file: File) {
    if (!consent) return setError("Please confirm you have the person's permission to use their likeness.");
    setUploading(true); setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("kind", "reference");
      fd.append("name", (name.trim() || file.name.replace(/\.[^.]+$/, "")).slice(0, 60));
      fd.append("source", "owned"); fd.append("consent", "true");
      const r = await fetch("/api/assets", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Upload failed");
      setCreateOpen(false); setName(""); setConsent(false);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Upload failed"); }
    setUploading(false);
  }

  async function remove(id: string) {
    if (!confirm("Delete this character? Videos already made with it are kept.")) return;
    setMenu(null);
    const r = await fetch(`/api/assets/${id}`, { method: "DELETE" });
    if (!r.ok) return setError("Could not delete it.");
    setItems((x) => x.filter((a) => a.id !== id));
  }

  const featured = items[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Characters</h1>
          <p className="mt-1.5 text-sm text-muted">Your presenters and actors — reuse them in talking videos and scenes.</p>
        </div>
        <Button size="md" onClick={() => { setCreateOpen(true); setError(null); }}>
          <Plus className="h-4 w-4" /> Create character
        </Button>
      </div>

      {error && <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      {loading ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>
      ) : !featured ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <UserSquare2 className="h-10 w-10 text-faint" />
          <p className="max-w-sm text-sm text-muted">No characters yet. Upload a clear, front-facing photo of a presenter (with their permission) to create one.</p>
          <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create your first character</Button>
        </div>
      ) : (
        <>
          <div className="card relative overflow-hidden">
            <div className="grid gap-0 md:grid-cols-[320px_1fr]">
              <div className="relative h-56 md:h-72">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={featured.url} alt={featured.name} className="h-full w-full object-cover" />
              </div>
              <div className="p-6">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11px] text-brand-light">
                  <Sparkles className="h-3 w-3" /> Latest character
                </span>
                <h2 className="font-display mt-3 text-2xl font-bold text-ink">{featured.name || "Untitled"}</h2>
                <p className="mt-2 max-w-md text-sm text-muted">Use this face as the presenter in a talking video, or animate the photo into a short clip.</p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Button size="sm" href={`/dashboard/actor?avatar=${featured.id}`}><Wand2 className="h-4 w-4" /> Use in a talking video</Button>
                  <Button size="sm" variant="outline" href="/dashboard/projects"><Video className="h-4 w-4" /> Animate in Video Studio</Button>
                  {featured.createdAt && <span className="inline-flex items-center gap-1.5 text-xs text-muted"><Clock className="h-3.5 w-3.5" /> {new Date(featured.createdAt).toLocaleDateString()}</span>}
                </div>
              </div>
            </div>
          </div>

          <div>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-faint">All characters ({items.length})</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((c) => (
                <div key={c.id} className="card group relative overflow-hidden transition-all hover:-translate-y-1 hover:border-brand/40">
                  <Link href={`/dashboard/actor?avatar=${c.id}`} className="relative block aspect-[4/3] overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.url} alt={c.name} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                    <div className="absolute inset-0 bg-gradient-to-t from-surface via-transparent" />
                  </Link>
                  <button type="button" onClick={() => setMenu(menu === c.id ? null : c.id)} aria-label="More actions"
                    className="absolute right-3 top-3 rounded-lg bg-black/50 p-1.5 text-white/90 backdrop-blur transition-opacity hover:bg-black/70 sm:opacity-0 sm:group-hover:opacity-100">
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                  {menu === c.id && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setMenu(null)} />
                      <div className="absolute right-3 top-11 z-20 w-48 overflow-hidden rounded-xl border border-line bg-elevated p-1 shadow-2xl">
                        <Link href={`/dashboard/actor?avatar=${c.id}`} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-ink-soft hover:bg-white/5"><Wand2 className="h-3.5 w-3.5" /> Use in talking video</Link>
                        <a href={c.url} download={`${c.name || "character"}.png`} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-ink-soft hover:bg-white/5"><Download className="h-3.5 w-3.5" /> Download photo</a>
                        <button type="button" onClick={() => remove(c.id)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-danger hover:bg-danger/10"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                      </div>
                    </>
                  )}
                  <div className="p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="truncate font-display font-semibold text-ink">{c.name || "Untitled"}</h3>
                      {c.createdAt && <span className="inline-flex shrink-0 items-center gap-1 text-xs text-faint"><Clock className="h-3 w-3" /> {new Date(c.createdAt).toLocaleDateString()}</span>}
                    </div>
                    {c.width ? <p className="mt-1 text-[11px] text-muted">{c.width}×{c.height}px</p> : null}
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => setCreateOpen(true)} className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-faint hover:border-brand/40 hover:text-brand-light">
                <Plus className="h-6 w-6" /><span className="text-sm">New character</span>
              </button>
            </div>
          </div>
        </>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setCreateOpen(false)} />
          <div className="relative w-full max-w-md rounded-2xl border border-line bg-elevated p-6 shadow-2xl">
            <button type="button" onClick={() => setCreateOpen(false)} className="absolute right-4 top-4 text-faint hover:text-ink"><X className="h-4 w-4" /></button>
            <h3 className="font-display text-lg font-semibold text-ink">Create character</h3>
            <p className="mt-1 text-xs text-muted">Upload a clear, well-lit, front-facing photo (PNG/JPG/WEBP).</p>
            <label className="mt-4 block text-sm text-ink-soft">Name
              <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} placeholder="e.g. Priya – presenter" className="mt-1.5 w-full rounded-xl border border-line bg-base/60 px-3 py-2.5 text-sm text-ink outline-none focus:border-brand/50" />
            </label>
            <label className="mt-3 flex items-start gap-2 text-xs text-muted">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
              I am this person or have their permission to use their face and likeness.
            </label>
            {error && <p className="mt-3 text-xs text-danger">{error}</p>}
            <button type="button" disabled={uploading} onClick={() => (consent ? fileRef.current?.click() : setError("Please confirm permission first."))}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-60">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Choose photo &amp; create
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
          </div>
        </div>
      )}
    </div>
  );
}
