"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera, Repeat, Images, Grid3x3, Layers, Upload, Loader2, AlertCircle, Sparkles,
  Maximize2, ChevronLeft, ChevronRight, ZoomIn, Download, FolderPlus, Clock, Trash2,
  ShieldCheck, Wallet, Store, Megaphone, Boxes, Check,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setCredits } from "@/store/slices/authSlice";
import { cn } from "@/lib/cn";

interface Asset { id: string; name: string; url: string; width: number; height: number }
interface Result { _id: string; kind: "image" | "video"; outputs: string[]; creditsUsed?: number; mock?: boolean }

const ACTIONS = [
  { k: "photoshoot", label: "Product Photoshoot", Icon: Camera },
  { k: "background", label: "Background Change", Icon: Repeat },
  { k: "angles", label: "Product Angles", Icon: Images },
  { k: "lifestyle", label: "Lifestyle Scene", Icon: Grid3x3 },
  { k: "batch", label: "Batch Generate", Icon: Layers },
];

const TYPES = [
  { k: "studio", name: "Studio", desc: "Clean & Premium", Icon: Camera, p: "studio-grade premium product photo, clean, sharp, professional" },
  { k: "lifestyle", name: "Lifestyle", desc: "Real-life Setup", Icon: Grid3x3, p: "lifestyle product photo in a natural real-life setting" },
  { k: "advertising", name: "Advertising", desc: "Ad Ready", Icon: Megaphone, p: "high-impact advertising hero shot, ad-ready composition, bold" },
  { k: "ecommerce", name: "E-commerce", desc: "Marketplace", Icon: Store, p: "e-commerce marketplace product photo, catalog ready, pure background" },
];

const SCENES = [
  { k: "white", name: "White Studio", p: "on a clean seamless white studio background" },
  { k: "luxury", name: "Luxury", p: "on a luxury marble podium with soft gold accents and silk" },
  { k: "nature", name: "Nature", p: "on natural stone with fresh green leaves and daylight" },
  { k: "indoor", name: "Indoor", p: "in a warm modern indoor lifestyle setting" },
];

const ASPECTS = ["1:1 (Product)", "4:5 (Portrait)", "16:9 (Banner)", "9:16 (Story)"];
/** Real image tiers (same as Text to Image): resolution and quality move together. */
const TIERS = [
  { q: "standard", res: "~1024px", label: "Standard" },
  { q: "hd", res: "~1536px", label: "High (HD)" },
  { q: "ultra", res: "up to 4096px (4K)", label: "Ultra 4K" },
];
const LIGHT = ["Soft Studio", "Hard Light", "Natural", "Dramatic"];
const CAMERA = ["Front", "Multiple (Auto)", "Top-down", "45°"];
const STYLE = ["Premium Product", "Minimal", "Vibrant", "Editorial"];

const PRESETS = ["Cosmetic (Premium)", "Electronics", "Fashion", "Food & Beverage", "Jewelry", "Fitness", "Home & Living", "Packaging"];

export function ProductStudio() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const fileRef = useRef<HTMLInputElement>(null);

  const [assets, setAssets] = useState<Asset[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [uploading, setUploading] = useState(false);

  const [type, setType] = useState("studio");
  const [scene, setScene] = useState("white");
  const [custom, setCustom] = useState("");
  const [aspect, setAspect] = useState(ASPECTS[0]);
  const [quality, setQuality] = useState("hd");
  const [actionMode, setActionMode] = useState("photoshoot");
  const [angles, setAngles] = useState(false);
  const [batchDone, setBatchDone] = useState<string | null>(null);
  const [light, setLight] = useState(LIGHT[0]);
  const [camera, setCamera] = useState(CAMERA[1]);
  const [style, setStyle] = useState(STYLE[0]);
  const [removeBg, setRemoveBg] = useState(true);
  const [shadow, setShadow] = useState(true);
  const [enhance, setEnhance] = useState(true);
  const [keepLogo, setKeepLogo] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [active, setActive] = useState(0);
  const [quote, setQuote] = useState<{ credits: number; demo: boolean } | null>(null);

  const NUM = 4;
  const selAsset = assets.find((a) => a.id === selected);
  const outputs = result?.outputs ?? [];
  const mainImg = outputs[active] || outputs[0] || selAsset?.url || "";

  const loadAssets = useCallback(async () => {
    const r = await fetch("/api/assets?kind=product");
    if (r.ok) { const d = await r.json(); setAssets(d.items); setSelected((s) => s || d.items[0]?.id || ""); }
  }, []);
  useEffect(() => { loadAssets(); }, [loadAssets]);

  useEffect(() => {
    fetch(`/api/estimate?task=image&units=${NUM}&quality=${quality}`).then((r) => r.json())
      .then((d) => setQuote(d.credits != null ? d : null)).catch(() => {});
  }, [user?.plan, quality]);

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true); setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("kind", "product");
      fd.append("name", file.name.replace(/\.[^.]+$/, "")); fd.append("source", "owned");
      const r = await fetch("/api/assets", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Upload failed");
      await loadAssets(); setSelected(d.asset.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Upload failed"); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  async function removeAsset(id: string) {
    await fetch(`/api/assets/${id}`, { method: "DELETE" });
    await loadAssets(); if (selected === id) setSelected("");
  }

  function buildPrompt() {
    const t = TYPES.find((x) => x.k === type)?.p || "";
    const s = scene === "custom" ? custom : SCENES.find((x) => x.k === scene)?.p || "";
    const extras = [
      `${style} style`, `${light} lighting`, `${camera} angle`,
      shadow && "soft realistic shadow and reflection",
      enhance && "ultra detailed, sharp, enhanced details",
      keepLogo && "keep brand logo and label readable",
      angles && "show the same product from a different camera angle in each image: front, side, 45-degree and top-down",
    ].filter(Boolean).join(", ");
    return `${t}, ${s}, ${extras}`.replace(/\s+,/g, ",");
  }

  async function runOne(assetId: string) {
    const mode = removeBg && scene === "white" && !angles ? "photoshoot" : "image";
    const r = await fetch("/api/studio/product", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, productAssetId: assetId, prompt: buildPrompt(), aspectRatio: aspect.split(" ")[0], numImages: NUM, quality, idempotencyKey: crypto.randomUUID() }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Generation failed");
    dispatch(setCredits(d.credits));
    return d.generation as Result;
  }

  async function generate() {
    if (actionMode === "batch") return batchGenerate();
    if (!selected) return setError("Upload or pick a product first.");
    setBusy(true); setError(null); setResult(null); setActive(0); setBatchDone(null);
    try {
      setResult(await runOne(selected));
    } catch (err) { setError(err instanceof Error ? err.message : "Generation failed"); }
    finally { setBusy(false); }
  }

  /** Batch: run the current settings over every uploaded product (up to 5). */
  async function batchGenerate() {
    const list = assets.slice(0, 5);
    if (!list.length) return setError("Upload at least one product first.");
    setBusy(true); setError(null); setResult(null); setActive(0);
    const all: string[] = [];
    let ok = 0;
    for (let i = 0; i < list.length; i++) {
      setBatchDone(`Generating ${i + 1} of ${list.length}: ${list[i].name || "product"}…`);
      try {
        const g = await runOne(list[i].id);
        all.push(...(g.outputs || []));
        ok++;
        setResult({ ...g, outputs: [...all] });
      } catch (err) { setError(`${list[i].name || "Product"}: ${err instanceof Error ? err.message : "failed"}`); }
    }
    setBatchDone(`Batch finished — ${ok} of ${list.length} products done, ${all.length} images. All are saved in My Creations.`);
    setBusy(false);
  }

  function applyAction(k: string) {
    setActionMode(k); setError(null); setAngles(false);
    if (k === "photoshoot") { setType("studio"); setScene("white"); setRemoveBg(true); }
    if (k === "background") { setRemoveBg(false); setScene("custom"); setTimeout(() => document.getElementById("product-custom-bg")?.focus(), 50); }
    if (k === "angles") { setType("ecommerce"); setCamera("Multiple (Auto)"); setAngles(true); }
    if (k === "lifestyle") { setType("lifestyle"); setScene("indoor"); setRemoveBg(false); }
    document.getElementById("product-settings")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function downloadAll() {
    outputs.forEach((u, i) => {
      const a = document.createElement("a");
      a.href = u; a.download = `photoshoot-${i + 1}.png`; a.target = "_blank";
      document.body.appendChild(a); a.click(); a.remove();
    });
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-light to-indigo text-white"><Camera className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">AI Product Photoshoot Studio</h1>
            <p className="text-sm text-muted">Create studio-grade product photos, lifestyle shots and campaign visuals with AI.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ACTIONS.map((a) => (
            <button key={a.k} type="button" onClick={() => applyAction(a.k)} className={cn("inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors",
              actionMode === a.k ? "bg-gradient-to-r from-brand-light to-indigo text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.9)]" : "border border-line bg-surface text-ink-soft hover:border-brand/40")}>
              <a.Icon className="h-4 w-4" /> {a.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)_minmax(0,0.85fr)]">
        {/* ===== Left: upload + settings ===== */}
        <div className="space-y-4">
          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">1. Upload Product</p>
            <div className="flex items-center gap-3">
              <button onClick={() => fileRef.current?.click()} className="relative h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-line bg-[conic-gradient(at_center,_#2a2a3a_25%,_#1f1f2e_0_50%,_#2a2a3a_0_75%,_#1f1f2e_0)] bg-[length:16px_16px]">
                {selAsset ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={selAsset.url} alt={selAsset.name} className="h-full w-full object-contain" /> : <Camera className="absolute inset-0 m-auto h-6 w-6 text-faint" />}
              </button>
              <div className="min-w-0 flex-1">
                <button onClick={() => fileRef.current?.click()} className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-line py-3 text-center hover:border-brand/40">
                  <Upload className="h-5 w-5 text-brand-light" />
                  <span className="text-[13px] font-semibold text-ink">Upload Product</span>
                  <span className="text-[10px] text-muted">Image / PNG / JPG · drag &amp; drop or browse</span>
                </button>
                <button onClick={() => fileRef.current?.click()} disabled={uploading} className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-brand/20 text-xs font-semibold text-brand-light hover:bg-brand/30">
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Repeat className="h-3.5 w-3.5" />} Replace
                </button>
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={onUpload} className="hidden" />
            </div>
            {assets.length > 1 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {assets.map((a) => (
                  <div key={a.id} className="group relative">
                    <button onClick={() => setSelected(a.id)} className={cn("block h-10 w-10 overflow-hidden rounded-lg border-2", selected === a.id ? "border-brand" : "border-transparent hover:border-line")}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}<img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                    </button>
                    <button onClick={() => removeAsset(a.id)} className="absolute -right-1 -top-1 hidden rounded bg-black/70 p-0.5 text-white group-hover:block"><Trash2 className="h-2.5 w-2.5" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div id="product-settings" className="card scroll-mt-20 p-4">
            <p className="mb-2.5 text-sm font-semibold text-ink-soft">2. Photoshoot Type</p>
            <div className="grid grid-cols-2 gap-2">
              {TYPES.map((t) => (
                <button key={t.k} onClick={() => setType(t.k)} className={cn("relative flex flex-col items-center gap-1 rounded-xl border p-2.5 text-center transition-all",
                  type === t.k ? "border-brand/60 bg-brand/15 ring-1 ring-brand/40" : "border-line bg-surface hover:border-brand/30")}>
                  {type === t.k && <Check className="absolute right-1.5 top-1.5 h-3 w-3 text-brand-light" />}
                  <t.Icon className="h-4 w-4 text-brand-light" />
                  <span className="text-[12px] font-semibold text-ink">{t.name}</span>
                  <span className="text-[9px] text-muted">{t.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-2.5 text-sm font-semibold text-ink-soft">3. Scene / Background</p>
            <div className="flex gap-2">
              {SCENES.map((s) => (
                <button key={s.k} onClick={() => setScene(s.k)} className={cn("flex-1 rounded-xl border px-1 py-3 text-[10px] font-medium transition-all",
                  scene === s.k ? "border-brand/60 bg-brand/15 text-ink ring-1 ring-brand/40" : "border-line bg-surface text-muted hover:border-brand/30")}>{s.name}</button>
              ))}
              <button onClick={() => setScene("custom")} className={cn("flex w-11 items-center justify-center rounded-xl border transition-all",
                scene === "custom" ? "border-brand/60 bg-brand/15 text-brand-light" : "border-line bg-surface text-faint hover:border-brand/30")}>+</button>
            </div>
            {scene === "custom" && (
              <input id="product-custom-bg" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Describe the new background, e.g. on a wooden table in a sunlit café…" className="mt-2 w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-xs text-ink outline-none focus:border-brand/50" />
            )}
          </div>

          <div className="card p-4">
            <p className="mb-2.5 text-sm font-semibold text-ink-soft">4. Style &amp; Settings</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Field label="Aspect Ratio"><select value={aspect} onChange={(e) => setAspect(e.target.value)} className="sel">{ASPECTS.map((a) => <option key={a}>{a}</option>)}</select></Field>
              <Field label="Lighting"><select value={light} onChange={(e) => setLight(e.target.value)} className="sel">{LIGHT.map((a) => <option key={a}>{a}</option>)}</select></Field>
              <Field label="Resolution"><select value={quality} onChange={(e) => setQuality(e.target.value)} className="sel">{TIERS.map((t) => <option key={t.q} value={t.q}>{t.res}</option>)}</select></Field>
              <Field label="Camera Angle"><select value={camera} onChange={(e) => setCamera(e.target.value)} className="sel">{CAMERA.map((a) => <option key={a}>{a}</option>)}</select></Field>
              <Field label="Quality"><select value={quality} onChange={(e) => setQuality(e.target.value)} className="sel">{TIERS.map((t) => <option key={t.q} value={t.q}>{t.label}</option>)}</select></Field>
              <Field label="Style"><select value={style} onChange={(e) => setStyle(e.target.value)} className="sel">{STYLE.map((a) => <option key={a}>{a}</option>)}</select></Field>
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-2.5 text-sm font-semibold text-ink-soft">5. Advanced Options</p>
            <div className="space-y-1">
              <Switch on={removeBg} set={setRemoveBg}>Remove Background</Switch>
              <Switch on={shadow} set={setShadow}>Shadow &amp; Reflection</Switch>
              <Switch on={enhance} set={setEnhance}>Enhance Details</Switch>
              <Switch on={keepLogo} set={setKeepLogo}>Keep Brand Logo</Switch>
            </div>
          </div>
        </div>

        {/* ===== Center: preview ===== */}
        <div className="card flex flex-col p-4">
          <div className="relative flex-1 overflow-hidden rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line" style={{ minHeight: 420 }}>
            <span className="absolute right-3 top-3 z-10 rounded-md bg-gradient-to-r from-amber to-brand-light px-2 py-0.5 text-[10px] font-bold text-black">{quality === "ultra" ? "4K" : quality === "hd" ? "HD+" : "HD"}</span>
            {busy ? (
              <div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-brand-light" /></div>
            ) : mainImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mainImg} alt="preview" className="h-full w-full object-contain" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-faint"><Camera className="h-10 w-10" /><span className="text-xs">Upload a product and generate your photoshoot</span></div>
            )}
            {outputs.length > 1 && (
              <>
                <button onClick={() => setActive((i) => (i - 1 + outputs.length) % outputs.length)} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-2 text-white hover:bg-black/75"><ChevronLeft className="h-4 w-4" /></button>
                <button onClick={() => setActive((i) => (i + 1) % outputs.length)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-2 text-white hover:bg-black/75"><ChevronRight className="h-4 w-4" /></button>
              </>
            )}
            <div className="absolute bottom-3 left-3 flex gap-1.5"><span className="rounded-md bg-black/55 p-1.5 text-white"><ZoomIn className="h-3.5 w-3.5" /></span></div>
            <span className="absolute bottom-3 right-3 rounded-md bg-black/55 p-1.5 text-white"><Maximize2 className="h-3.5 w-3.5" /></span>
          </div>
          {outputs.length > 0 && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {outputs.map((u, i) => (
                <button key={i} onClick={() => setActive(i)} className={cn("h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2", active === i ? "border-brand" : "border-transparent hover:border-line")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}<img src={u} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ===== Right: batch + actions ===== */}
        <div className="space-y-4">
          <div className="card p-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink-soft"><Boxes className="h-4 w-4 text-brand-light" /> Batch Variations <span className="text-faint">(Auto)</span></p>
            <div className="grid grid-cols-3 gap-2">
              {(outputs.length ? outputs : Array.from({ length: 6 })).slice(0, 6).map((u, i) => (
                <button key={i} onClick={() => typeof u === "string" && setActive(i)} className="aspect-square overflow-hidden rounded-lg bg-gradient-to-br from-surface to-base ring-1 ring-line">
                  {typeof u === "string" ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={u} alt="" className="h-full w-full object-cover" /> : null}
                </button>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">Output &amp; Actions</p>
            <div className="space-y-2 text-sm">
              <Row Icon={Images} label="Generated Images" v={String(outputs.length || NUM)} />
              <Row Icon={Wallet} label="Total Cost" v={`≈ ${quote?.credits ?? NUM * 30} Credits`} />
              <Row Icon={Clock} label="Generation Time" v="≈ 40–60 sec" />
            </div>
            <button onClick={generate} disabled={busy} className="btn-sheen mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light via-brand to-indigo py-3.5 text-sm font-bold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)] disabled:opacity-60">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
              <span>{actionMode === "batch" ? `Batch Generate (${Math.min(5, assets.length)} products)` : "Generate Photoshoot"} <span className="font-normal opacity-90">(≈ {quote ? (quote.credits * (actionMode === "batch" ? Math.max(1, Math.min(5, assets.length)) : 1)).toLocaleString() : "…"} Credits)</span></span>
            </button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button onClick={downloadAll} disabled={!outputs.length} className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40 disabled:opacity-50"><Download className="h-4 w-4" /> Download All</button>
              <Link href="/dashboard/projects" className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40"><FolderPlus className="h-4 w-4" /> Add to Project</Link>
            </div>
            {quote?.demo && <p className="mt-2 text-[11px] text-accent">Demo engine — add a real provider key for production output.</p>}
            {batchDone && <p className="mt-3 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-xs text-ink-soft">{batchDone}</p>}
            {error && <p className="mt-3 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
            {user && <p className="mt-2 text-[11px] text-faint">Balance: {user.credits.toLocaleString()} credits</p>}
          </div>

          <p className="flex items-start gap-2 px-1 text-[11px] text-muted"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" /> Upload only images you have the rights to use. Source &amp; license are stored with every asset.</p>
        </div>
      </div>

      {/* Presets */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-ink-soft">AI Templates &amp; Scene Presets</p>
          <span className="text-xs text-brand-light">View All →</span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {PRESETS.map((p) => (
            <button key={p} onClick={() => { setCustom(p); setScene("custom"); }} className="flex w-32 shrink-0 flex-col gap-2 rounded-xl border border-line bg-surface p-2 text-left hover:border-brand/40">
              <span className="aspect-[4/3] rounded-lg bg-gradient-to-br from-brand/20 to-indigo/10 ring-1 ring-line" />
              <span className="truncate text-[11px] font-medium text-ink-soft">{p}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-[11px]"><span className="mb-1 block text-muted">{label}</span>{children}</label>;
}
function Switch({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button onClick={() => set(!on)} className="flex w-full items-center justify-between rounded-lg px-1 py-1.5 text-[13px] text-ink-soft hover:bg-white/[0.03]">
      <span>{children}</span>
      <span className={cn("relative h-5 w-9 rounded-full transition-colors", on ? "bg-brand" : "bg-line")}>
        <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", on ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}
function Row({ Icon, label, v }: { Icon: typeof Clock; label: string; v: string }) {
  return <div className="flex items-center justify-between"><span className="inline-flex items-center gap-2 text-muted"><Icon className="h-4 w-4 text-faint" /> {label}</span><span className="font-semibold text-ink-soft">{v}</span></div>;
}
