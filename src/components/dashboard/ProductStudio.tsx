"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Package, Upload, Loader2, Wand2, AlertCircle, ImageIcon, Film, Scissors, Trash2, ShieldCheck,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setCredits } from "@/store/slices/authSlice";
import { cn } from "@/lib/cn";

interface Asset {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  rights?: { commercialUse?: boolean; source?: string };
}
interface Result {
  _id: string;
  kind: "image" | "video";
  outputs: string[];
  creditsUsed?: number;
  mock?: boolean;
}

type Mode = "image" | "photoshoot" | "video";
const RATIOS = ["1:1", "16:9", "9:16", "4:5"];
const DURATIONS = [4, 6, 8, 10];

export function ProductStudio() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const fileRef = useRef<HTMLInputElement>(null);

  const [assets, setAssets] = useState<Asset[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [mode, setMode] = useState<Mode>("image");
  const [prompt, setPrompt] = useState("");
  const [ratio, setRatio] = useState("1:1");
  const [duration, setDuration] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [quote, setQuote] = useState<{ credits: number; model: string; demo: boolean } | null>(null);

  const loadAssets = useCallback(async () => {
    const r = await fetch("/api/assets?kind=product");
    if (r.ok) {
      const d = await r.json();
      setAssets(d.items);
      setSelected((s) => s || d.items[0]?.id || "");
    }
  }, []);
  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  useEffect(() => {
    const task = mode === "video" ? "video" : "image";
    const units = mode === "video" ? duration : 1;
    fetch(`/api/estimate?task=${task}&units=${units}`)
      .then((r) => r.json())
      .then((d) => setQuote(d.credits != null ? d : null))
      .catch(() => undefined);
  }, [mode, duration, user?.plan]);

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "product");
      fd.append("name", file.name.replace(/\.[^.]+$/, ""));
      fd.append("source", "owned");
      const r = await fetch("/api/assets", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Upload failed");
      await loadAssets();
      setSelected(d.asset.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeAsset(id: string) {
    await fetch(`/api/assets/${id}`, { method: "DELETE" });
    await loadAssets();
    if (selected === id) setSelected("");
  }

  const canGo = !busy && selected && (mode === "photoshoot" || prompt.trim().length >= 3);

  async function generate() {
    if (!canGo) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await fetch("/api/studio/product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          productAssetId: selected,
          prompt,
          aspectRatio: ratio,
          duration,
          numImages: 2,
          idempotencyKey: crypto.randomUUID(),
        }),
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

  const modeBtn = (m: Mode, label: string, Icon: typeof ImageIcon) => (
    <button
      onClick={() => setMode(m)}
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all",
        mode === m ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "text-muted hover:text-ink-soft"
      )}
    >
      <Icon className="h-4 w-4" /> {label}
    </button>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Image &amp; Product Studio
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Upload a product photo and turn it into ad images, a clean photoshoot or a product video.
        </p>
      </div>

      {/* Product picker */}
      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-ink">1. Choose your product</p>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-ink-soft hover:border-brand/40"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Upload photo
          </button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={onUpload} className="hidden" />
        </div>
        {assets.length === 0 ? (
          <button
            onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line py-10 text-sm text-muted hover:border-brand/40"
          >
            <Package className="h-7 w-7 text-faint" />
            Upload a product photo (PNG, JPG, WebP) to begin
          </button>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
            {assets.map((a) => (
              <div key={a.id} className="group relative">
                <button
                  onClick={() => setSelected(a.id)}
                  className={cn(
                    "block aspect-square w-full overflow-hidden rounded-xl border-2 transition-all",
                    selected === a.id ? "border-brand" : "border-transparent hover:border-line"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                </button>
                <button
                  onClick={() => removeAsset(a.id)}
                  className="absolute right-1 top-1 hidden rounded-md bg-black/60 p-1 text-white group-hover:block"
                  title="Delete"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 flex items-start gap-2 text-xs text-muted">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
          Upload only images you have the rights to use. Source and license are stored with each asset.
        </p>
      </div>

      {/* Mode + controls */}
      <div className="card p-5">
        <p className="mb-3 text-sm font-semibold text-ink">2. What do you want to make?</p>
        <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1">
          {modeBtn("image", "Product → Image", ImageIcon)}
          {modeBtn("photoshoot", "Photoshoot", Scissors)}
          {modeBtn("video", "Product → Video", Film)}
        </div>

        {mode !== "photoshoot" ? (
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder={
              mode === "video"
                ? "Describe the ad video — e.g. slow cinematic rotation on marble, soft light"
                : "Describe the ad image — scene, mood, lighting, background"
            }
            className="mt-4 w-full resize-none rounded-xl border border-line bg-base/60 p-4 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
          />
        ) : (
          <p className="mt-4 text-sm text-muted">
            Removes the background from your product and places it on a clean backdrop, ready for ads.
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-end gap-5">
          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-faint">Aspect ratio</p>
            <div className="flex gap-1.5">
              {RATIOS.map((r) => (
                <Chip key={r} active={ratio === r} onClick={() => setRatio(r)}>{r}</Chip>
              ))}
            </div>
          </div>
          {mode === "video" && (
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-faint">Duration</p>
              <div className="flex gap-1.5">
                {DURATIONS.map((d) => (
                  <Chip key={d} active={duration === d} onClick={() => setDuration(d)}>{d}s</Chip>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted">
            Cost <span className="font-semibold text-ink-soft">{quote ? `${quote.credits} cr` : "—"}</span>
            {quote?.demo && <span className="ml-1.5 text-accent">· demo engine</span>}
          </span>
          <button
            onClick={generate}
            disabled={!canGo}
            className="btn-sheen inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.9)] transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
          >
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Generating…</> : <><Wand2 className="h-4 w-4" /> Generate</>}
          </button>
        </div>

        {error && (
          <p className="mt-4 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </p>
        )}
        {user && <p className="mt-3 text-xs text-faint">Balance: {user.credits.toLocaleString()} credits</p>}
      </div>

      {/* Result */}
      {result && (
        <div className="card p-5">
          <p className="mb-3 text-sm font-semibold text-ink">Result {result.mock && <span className="ml-1 text-accent">· demo</span>}</p>
          {result.kind === "video" ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video src={`${result.outputs[0]}#t=0.1`} controls playsInline className="w-full max-w-lg rounded-xl bg-black" />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {result.outputs.map((u, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={u} alt="result" className="aspect-square w-full rounded-xl object-cover" />
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-faint">Saved to My Creations · {result.creditsUsed ?? 0} credits</p>
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
        active ? "border-brand/50 bg-brand/15 text-brand-light" : "border-line bg-surface text-muted hover:text-ink-soft"
      )}
    >
      {children}
    </button>
  );
}
