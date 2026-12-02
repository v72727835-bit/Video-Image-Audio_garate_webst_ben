"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, Loader2, Trash2, FolderOpen, ShieldCheck, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";

interface Asset {
  id: string;
  kind: string;
  name: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  rights?: { source?: string; commercialUse?: boolean; consent?: boolean };
  createdAt?: string;
}

const KINDS = ["all", "product", "logo", "background", "reference", "image"];

export default function AssetsPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Asset[]>([]);
  const [tab, setTab] = useState("all");
  const [uploadKind, setUploadKind] = useState("product");
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/assets?kind=${tab}`);
    if (r.ok) setItems((await r.json()).items);
    setLoading(false);
  }, [tab]);
  useEffect(() => {
    load();
  }, [load]);

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("kind", uploadKind);
        fd.append("name", file.name.replace(/\.[^.]+$/, ""));
        fd.append("source", "owned");
        const r = await fetch("/api/assets", { method: "POST", body: fd });
        if (!r.ok) throw new Error((await r.json()).error || "Upload failed");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove(id: string) {
    await fetch(`/api/assets/${id}`, { method: "DELETE" });
    setItems((p) => p.filter((a) => a.id !== id));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Assets</h1>
          <p className="mt-1.5 text-sm text-muted">Your uploaded products, logos and backgrounds — reused across studios.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={uploadKind}
            onChange={(e) => setUploadKind(e.target.value)}
            className="rounded-full border border-line bg-surface px-3 py-2 text-sm text-ink-soft outline-none"
          >
            {KINDS.filter((k) => k !== "all").map((k) => (
              <option key={k} value={k} className="bg-base capitalize">{k}</option>
            ))}
          </select>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="btn-sheen inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light to-indigo px-4 text-sm font-medium text-white"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload
          </button>
          <input ref={fileRef} type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={onUpload} className="hidden" />
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1">
        {KINDS.map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              "shrink-0 rounded-full px-4 py-1.5 text-sm font-medium capitalize transition-all",
              tab === k ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "text-muted hover:text-ink"
            )}
          >
            {k}
          </button>
        ))}
      </div>

      {error && (
        <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
      )}

      {loading ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>
      ) : items.length === 0 ? (
        <button
          onClick={() => fileRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-16 text-sm text-muted hover:border-brand/40"
        >
          <FolderOpen className="h-8 w-8 text-faint" />
          No assets yet — upload product photos, logos or backgrounds
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((a) => (
            <div key={a.id} className="card group overflow-hidden p-0">
              <div className="relative aspect-square bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                <span className="absolute left-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-semibold capitalize text-white">{a.kind}</span>
                <button
                  onClick={() => remove(a.id)}
                  className="absolute right-2 top-2 hidden rounded-md bg-black/60 p-1.5 text-white group-hover:block"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="p-3">
                <p className="truncate text-sm text-ink-soft">{a.name || "Untitled"}</p>
                <div className="mt-1 flex items-center justify-between text-[11px] text-faint">
                  <span>{a.width}×{a.height}</span>
                  <span className="inline-flex items-center gap-1">
                    {a.rights?.commercialUse ? (
                      <><ShieldCheck className="h-3 w-3 text-teal" /> {a.rights?.source || "owned"}</>
                    ) : (
                      <><ShieldAlert className="h-3 w-3 text-amber" /> no commercial</>
                    )}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
