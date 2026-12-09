"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check, Loader2, Upload, Layers, Download, Palette as PaletteIcon, Images, FileImage,
  Crop, Sparkles, BookOpen, Plus, Leaf, Droplet, Shield, Flower2, MonitorPlay, Film,
  Globe, Briefcase, Eye, Pencil, CheckCircle2, Circle, Maximize2, X,
} from "lucide-react";
import { cn } from "@/lib/cn";

interface Color { hex: string; role: string }
interface Font { name: string; role: string }
interface Kit { name: string; tagline: string; category: string; voice: string; logoAssetId: string | null; logoUrl: string; colors: Color[]; fonts: Font[] }
interface Asset { id: string; name: string; url: string; kind: string }

const SUBTABS = [
  { k: "kit", label: "Brand Kit", Icon: PaletteIcon },
  { k: "templates", label: "Templates Library", Icon: Layers },
  { k: "assets", label: "Brand Assets", Icon: Images },
  { k: "resizer", label: "Multi-Format Resizer", Icon: Crop },
  { k: "presets", label: "Style Presets", Icon: Sparkles },
  { k: "guidelines", label: "Brand Guidelines", Icon: BookOpen },
];
const CATEGORIES = ["Cosmetics & Skincare", "Electronics", "Fashion", "Food & Beverage", "Fitness", "SaaS / Tech", "Other"];
const VOICES = ["Premium & Trustworthy", "Friendly & Approachable", "Bold & Energetic", "Minimal & Modern"];
const FORMATS = [
  { key: "16:9", label: "YouTube (16:9) – 4K", Icon: MonitorPlay },
  { key: "9:16", label: "Instagram Reel (9:16)", Icon: Film },
  { key: "1:1", label: "Facebook (1:1 / 16:9)", Icon: Globe },
  { key: "4:5", label: "Google Ads (16:9 / 1:1)", Icon: FileImage },
  { key: "1:1b", label: "LinkedIn (1:1)", Icon: Briefcase },
];
const TEMPLATE_FILTERS = ["All", "Social Media", "Product Ad", "Promo", "Launch", "Festive", "Story"];
const TEMPLATES = [
  { name: "Product Ad (16:9)", cat: "Product Ad", fmt: "16:9" },
  { name: "Social Reel (9:16)", cat: "Social Media", fmt: "9:16" },
  { name: "Promo (1:1)", cat: "Promo", fmt: "1:1" },
  { name: "New Launch (9:16)", cat: "Launch", fmt: "9:16" },
  { name: "Offer Ad (1:1)", cat: "Promo", fmt: "1:1" },
  { name: "Festive Post (4:5)", cat: "Festive", fmt: "4:5" },
  { name: "Story (9:16)", cat: "Story", fmt: "9:16" },
  { name: "Feed Portrait (4:5)", cat: "Social Media", fmt: "4:5" },
];
const SECTION: Record<string, string> = { kit: "brand-identity", templates: "brand-templates", assets: "brand-assets", resizer: "brand-formats", presets: "brand-style" };
const ICONS = [Leaf, Droplet, Shield, Sparkles, Flower2];

export default function BrandPage() {
  const logoRef = useRef<HTMLInputElement>(null);
  const assetRef = useRef<HTMLInputElement>(null);
  const [kit, setKit] = useState<Kit | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [subtab, setSubtab] = useState("kit");
  const [tFilter, setTFilter] = useState("All");
  const [exportAsset, setExportAsset] = useState("");
  const [formats, setFormats] = useState<string[]>(["16:9", "9:16", "1:1"]);
  const [applyLogo, setApplyLogo] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [outputs, setOutputs] = useState<{ format: string; url: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [customW, setCustomW] = useState("1200");
  const [customH, setCustomH] = useState("628");
  const [showCustom, setShowCustom] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  function openTab(k: string) {
    setSubtab(k);
    if (k === "guidelines") return setGuideOpen(true);
    scrollTo(SECTION[k] || "brand-identity");
  }
  function addCustom() {
    const w = Math.round(Number(customW)), h = Math.round(Number(customH));
    if (!(w >= 256 && h >= 256 && w <= 4096 && h <= 4096)) return setError("Custom size must be between 256 and 4096 px on each side.");
    const key = `${w}x${h}`;
    setFormats((p) => (p.includes(key) ? p : [...p, key]));
    setShowCustom(false); setError(null);
  }

  const loadKit = useCallback(async () => { const r = await fetch("/api/brand"); if (r.ok) setKit((await r.json()).kit); }, []);
  const loadAssets = useCallback(async () => {
    const r = await fetch("/api/assets");
    if (r.ok) { const d = await r.json(); setAssets(d.items); setExportAsset((s) => s || d.items[0]?.id || ""); }
  }, []);
  useEffect(() => { loadKit(); loadAssets(); }, [loadKit, loadAssets]);

  async function save(patch: Partial<Kit>) {
    if (!kit) return;
    setSaving(true);
    const r = await fetch("/api/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...kit, ...patch }) });
    if (r.ok) { setKit((await r.json()).kit); setSavedAt(true); setTimeout(() => setSavedAt(false), 1500); }
    setSaving(false);
  }

  async function uploadLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    const fd = new FormData(); fd.append("file", file); fd.append("kind", "logo"); fd.append("name", "Brand logo");
    const r = await fetch("/api/assets", { method: "POST", body: fd });
    if (r.ok) { const d = await r.json(); await loadAssets(); await save({ logoAssetId: d.asset.id }); }
    if (logoRef.current) logoRef.current.value = "";
  }
  async function uploadAsset(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    const fd = new FormData(); fd.append("file", file); fd.append("kind", "reference"); fd.append("name", file.name.replace(/\.[^.]+$/, "")); fd.append("source", "owned");
    const r = await fetch("/api/assets", { method: "POST", body: fd });
    if (r.ok) await loadAssets();
    if (assetRef.current) assetRef.current.value = "";
  }

  async function runExport() {
    if (!exportAsset || !formats.length) return setError("Pick an image and at least one format.");
    setExporting(true); setError(null); setOutputs([]);
    try {
      const fmts = formats.map((f) => (f === "1:1b" ? "1:1" : f));
      const r = await fetch("/api/brand/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId: exportAsset, formats: [...new Set(fmts)], applyLogo }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Export failed");
      setOutputs(d.outputs);
    } catch (err) { setError(err instanceof Error ? err.message : "Export failed"); }
    finally { setExporting(false); }
  }

  if (!kit) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>;

  const roleLabels = ["Primary", "Secondary", "Accent", "Background", "Text"];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-light to-indigo text-white"><Layers className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">Brand Studio – Brand Kit, Templates &amp; Multi-Format</h1>
            <p className="text-sm text-muted">Create, manage and apply your brand identity across videos, images, ads and campaigns.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => save({})} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo px-3.5 py-2 text-xs font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.9)] disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {savedAt ? "Saved" : "Brand Kit"}</button>
          <HeaderBtn Icon={Images} onClick={() => openTab("templates")}>Templates</HeaderBtn>
          <HeaderBtn Icon={FileImage} onClick={() => openTab("assets")}>Brand Assets</HeaderBtn>
          <Link href="/dashboard/projects" className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink-soft hover:border-brand/40"><Eye className="h-4 w-4" /> Apply to Project</Link>
        </div>
      </div>

      {/* Sub tabs */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {SUBTABS.map((t) => (
          <button key={t.k} type="button" onClick={() => openTab(t.k)} className={cn("inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-semibold transition-colors",
            subtab === t.k ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "border border-line bg-surface text-ink-soft hover:border-brand/40")}>
            <t.Icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)]">
        <div className="space-y-4">
          {/* 1. Identity */}
          <div id="brand-identity" className="card scroll-mt-20 p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">1. Brand Identity</p>
            <div className="flex flex-col gap-4 sm:flex-row">
              <button onClick={() => logoRef.current?.click()} className="flex h-36 w-full shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-surface text-faint hover:border-brand/40 sm:w-44">
                {kit.logoUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={kit.logoUrl} alt="logo" className="h-20 w-full object-contain p-1" /> : <Upload className="h-6 w-6 text-brand-light" />}
                <span className="text-[13px] font-semibold text-ink">{kit.logoUrl ? "Replace Logo" : "Upload Logo"}</span>
                <span className="text-[9px] text-muted">PNG, SVG, JPG – Max 10 MB</span>
              </button>
              <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={uploadLogo} className="hidden" />
              <div className="flex-1 space-y-2.5">
                <Row label="Brand Name"><input value={kit.name} onChange={(e) => setKit({ ...kit, name: e.target.value })} onBlur={() => save({})} className="sel" /></Row>
                <Row label="Tagline / Slogan"><input value={kit.tagline} onChange={(e) => setKit({ ...kit, tagline: e.target.value })} onBlur={() => save({})} className="sel" /></Row>
                <Row label="Brand Category"><select value={kit.category} onChange={(e) => { setKit({ ...kit, category: e.target.value }); save({ category: e.target.value }); }} className="sel">{[kit.category, ...CATEGORIES.filter((c) => c !== kit.category)].map((c) => <option key={c}>{c}</option>)}</select></Row>
                <Row label="Brand Voice (Tone)"><select value={kit.voice} onChange={(e) => { setKit({ ...kit, voice: e.target.value }); save({ voice: e.target.value }); }} className="sel">{[kit.voice, ...VOICES.filter((c) => c !== kit.voice)].map((c) => <option key={c}>{c}</option>)}</select></Row>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* 2. Colours */}
            <div className="card p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">2. Brand Colours</p>
              <div className="flex flex-wrap gap-2">
                {kit.colors.map((c, i) => (
                  <div key={i} className="text-center">
                    <label className="block h-14 w-14 cursor-pointer overflow-hidden rounded-xl border border-line" style={{ background: c.hex }}>
                      <input type="color" value={c.hex.length === 7 ? c.hex : "#8b5cf6"} onChange={(e) => { const colors = [...kit.colors]; colors[i] = { ...c, hex: e.target.value }; setKit({ ...kit, colors }); }} onBlur={() => save({})} className="h-full w-full cursor-pointer opacity-0" />
                    </label>
                    <p className="mt-1 text-[9px] text-muted">{c.hex}</p>
                    <p className="text-[9px] text-faint">{c.role || roleLabels[i] || "Colour"}</p>
                  </div>
                ))}
                <button onClick={() => { const colors = [...kit.colors, { hex: "#8B5CF6", role: "Custom" }]; setKit({ ...kit, colors }); save({ colors }); }} className="flex h-14 w-14 flex-col items-center justify-center rounded-xl border border-dashed border-line text-faint hover:border-brand/40"><Plus className="h-4 w-4" /><span className="text-[8px]">Add</span></button>
              </div>
            </div>

            {/* 3. Fonts */}
            <div className="card p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">3. Brand Fonts</p>
              <div className="flex flex-wrap gap-2">
                {kit.fonts.map((f, i) => (
                  <div key={i} className={cn("rounded-xl border px-4 py-2.5 text-center", i === 0 ? "border-brand/60 bg-brand/15 ring-1 ring-brand/40" : "border-line bg-surface")}>
                    <p className="text-lg font-bold text-ink">Aa</p>
                    <p className="text-[10px] text-ink-soft">{f.name}</p>
                    <p className="text-[9px] text-faint">{f.role}</p>
                  </div>
                ))}
                <button onClick={() => { const fonts = [...kit.fonts, { name: "Inter", role: "UI" }]; setKit({ ...kit, fonts }); save({ fonts }); }} className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-4 text-faint hover:border-brand/40"><Plus className="h-4 w-4" /><span className="text-[9px]">Add Font</span></button>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* 4. Assets */}
            <div id="brand-assets" className="card scroll-mt-20 p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">4. Brand Assets</p>
              <div className="flex flex-wrap gap-2">
                {assets.slice(0, 5).map((a) => (
                  <button key={a.id} onClick={() => setExportAsset(a.id)} className={cn("h-14 w-14 overflow-hidden rounded-xl border-2", exportAsset === a.id ? "border-brand" : "border-transparent hover:border-line")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}<img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                  </button>
                ))}
                <button onClick={() => assetRef.current?.click()} className="flex h-14 w-14 flex-col items-center justify-center rounded-xl border border-dashed border-line text-faint hover:border-brand/40"><Plus className="h-4 w-4" /><span className="text-[8px]">Add More</span></button>
                <input ref={assetRef} type="file" accept="image/*" onChange={uploadAsset} className="hidden" />
              </div>
            </div>

            {/* 5. Icons */}
            <div id="brand-style" className="card scroll-mt-20 p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">5. Icon &amp; Element Style</p>
              <div className="flex flex-wrap gap-2">
                {ICONS.map((Ic, i) => (
                  <span key={i} className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface text-brand-light"><Ic className="h-5 w-5" /></span>
                ))}
                <button type="button" title="Upload your own icon or element" onClick={() => assetRef.current?.click()} className="flex h-12 w-12 flex-col items-center justify-center rounded-xl border border-dashed border-line text-faint hover:border-brand/40"><Plus className="h-4 w-4" /><span className="text-[8px]">Add</span></button>
              </div>
            </div>
          </div>

          {/* 6. Template library */}
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-soft">6. Template Library <span className="text-faint">(Brand Aligned)</span></p>
              <button type="button" onClick={() => setTFilter("All")} className="text-xs text-brand-light hover:underline">View All →</button>
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {TEMPLATE_FILTERS.map((f) => (
                <button key={f} onClick={() => setTFilter(f)} className={cn("rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors", tFilter === f ? "bg-brand/20 text-ink ring-1 ring-brand/40" : "border border-line bg-surface text-muted hover:text-ink-soft")}>{f}</button>
              ))}
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {TEMPLATES.filter((t) => tFilter === "All" || t.cat === tFilter).map((t) => (
                <button key={t.name} type="button" onClick={() => {
                  setFormats([t.fmt]); setSubtab("resizer"); setNotice(`Template “${t.name}” selected — pick an image in Brand Assets and press Generate.`);
                  scrollTo("brand-formats");
                }} className="group w-32 shrink-0 text-left">
                  <span className="relative block overflow-hidden rounded-xl bg-gradient-to-br from-brand/20 to-indigo/10 ring-1 ring-line group-hover:ring-brand/60" style={{ aspectRatio: t.fmt.replace(":", "/") }}>
                    {(assets.find((a) => a.id === exportAsset) || assets[0]) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={(assets.find((a) => a.id === exportAsset) || assets[0]).url} alt="" className="h-full w-full object-cover opacity-80" />
                    )}
                    <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[9px] text-white">{kit.name}</span>
                  </span>
                  <span className="mt-1 block text-[11px] font-medium text-ink-soft">{t.name}</span>
                </button>
              ))}
              {TEMPLATES.filter((t) => tFilter === "All" || t.cat === tFilter).length === 0 && <p className="py-6 text-xs text-muted">No templates in “{tFilter}” yet.</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* 7. Multi-format output */}
            <div id="brand-formats" className="card scroll-mt-20 p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">7. Multi-Format Output</p>
              <div className="space-y-1.5">
                {FORMATS.map((f) => {
                  const on = formats.includes(f.key);
                  return (
                    <button key={f.key} onClick={() => setFormats((p) => (p.includes(f.key) ? p.filter((x) => x !== f.key) : [...p, f.key]))} className="flex w-full items-center justify-between rounded-lg border border-line bg-surface/50 px-3 py-2 text-[12px] hover:border-brand/40">
                      <span className="inline-flex items-center gap-2 text-ink-soft"><f.Icon className="h-4 w-4 text-faint" /> {f.label}</span>
                      {on ? <CheckCircle2 className="h-4 w-4 text-teal" /> : <Circle className="h-4 w-4 text-faint" />}
                    </button>
                  );
                })}
                {formats.filter((f) => /^\d+x\d+$/.test(f)).map((f) => (
                  <button key={f} type="button" onClick={() => setFormats((p) => p.filter((x) => x !== f))} title="Remove" className="flex w-full items-center justify-between rounded-lg border border-line bg-surface/50 px-3 py-2 text-[12px] hover:border-brand/40">
                    <span className="inline-flex items-center gap-2 text-ink-soft"><Crop className="h-4 w-4 text-faint" /> Custom {f.replace("x", " × ")} px</span><CheckCircle2 className="h-4 w-4 text-teal" />
                  </button>
                ))}
                {showCustom ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-brand/40 bg-surface/50 px-2 py-1.5 text-[12px]">
                    <input value={customW} onChange={(e) => setCustomW(e.target.value.replace(/\D/g, "").slice(0, 4))} className="w-16 rounded border border-line bg-base/60 px-1.5 py-1 text-ink outline-none" aria-label="Width" />
                    <span className="text-faint">×</span>
                    <input value={customH} onChange={(e) => setCustomH(e.target.value.replace(/\D/g, "").slice(0, 4))} className="w-16 rounded border border-line bg-base/60 px-1.5 py-1 text-ink outline-none" aria-label="Height" />
                    <span className="text-faint">px</span>
                    <button type="button" onClick={addCustom} className="ml-auto rounded bg-brand/20 px-2 py-1 text-[11px] font-semibold text-brand-light hover:bg-brand/30">Add</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setShowCustom(true)} className="flex w-full items-center justify-between rounded-lg border border-line bg-surface/50 px-3 py-2 text-[12px] text-muted hover:border-brand/40"><span className="inline-flex items-center gap-2"><Crop className="h-4 w-4 text-faint" /> Custom Size</span><Plus className="h-4 w-4" /></button>
                )}
              </div>
              <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-muted"><input type="checkbox" checked={applyLogo} onChange={(e) => setApplyLogo(e.target.checked)} /> Stamp brand logo</label>
            </div>

            {/* 8. Apply & generate */}
            <div className="card flex flex-col p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">8. Apply &amp; Generate</p>
              <p className="mb-2 text-[11px] text-muted">Use your Brand Kit in any workflow.</p>
              <div className="space-y-1.5 text-[12px]">
                <p className="flex items-center gap-1.5 text-ink-soft"><CheckCircle2 className="h-3.5 w-3.5 text-teal" /> Apply brand style (logo, colours, fonts)</p>
                <p className="flex items-center gap-1.5 text-ink-soft"><CheckCircle2 className="h-3.5 w-3.5 text-teal" /> Use brand assets &amp; templates</p>
                <p className="flex items-center gap-1.5 text-ink-soft"><CheckCircle2 className="h-3.5 w-3.5 text-teal" /> Generate brand-compliant video / image</p>
              </div>
              <button onClick={runExport} disabled={exporting || !exportAsset || !formats.length} className="btn-sheen mt-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light via-brand to-indigo py-3.5 text-sm font-bold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)] disabled:opacity-60">
                {exporting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />} Generate with Brand Kit
              </button>
            </div>
          </div>

          {notice && <p className="rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-sm text-ink-soft">{notice}</p>}
          {error && <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          {outputs.length > 0 && (
            <div className="card p-4">
              <p className="mb-3 text-sm font-semibold text-ink-soft">Brand-ready outputs</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {outputs.map((o) => (
                  <div key={o.url} className="overflow-hidden rounded-xl border border-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}<img src={o.url} alt={o.format} className="aspect-square w-full object-cover" />
                    <div className="flex items-center justify-between p-2 text-xs"><span className="text-ink-soft">{o.format}</span><a href={o.url} target="_blank" rel="noreferrer" className="text-brand-light"><Download className="h-3.5 w-3.5" /></a></div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ===== Right: brand preview ===== */}
        <div className="space-y-4">
          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">Brand Preview <span className="text-faint">(Ad Creative)</span></p>
            <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line">
              {kit.logoUrl || assets[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={assets[0]?.url || kit.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-faint"><FileImage className="h-10 w-10" /><span className="text-xs">Your brand ad preview appears here</span></div>
              )}
              <span className="absolute left-3 top-3 font-display text-lg font-bold text-white drop-shadow">{kit.name}</span>
              <span className="absolute bottom-3 left-3 rounded bg-black/55 px-2 py-0.5 text-[10px] text-white">{kit.tagline}</span>
              <button type="button" onClick={() => setPreviewOpen(true)} title="Enlarge" className="absolute bottom-3 right-3 text-white/80 hover:text-white"><Maximize2 className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPreviewOpen(true)} className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40"><Eye className="h-4 w-4" /> Preview</button>
              <Link href="/dashboard/ads" className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40"><Pencil className="h-4 w-4" /> Edit Brand Ad</Link>
            </div>
          </div>
        </div>
      </div>

      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setPreviewOpen(false)}>
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl border border-line bg-elevated" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setPreviewOpen(false)} className="absolute right-3 top-3 z-10 rounded-full bg-black/60 p-1.5 text-white"><X className="h-4 w-4" /></button>
            {(assets.find((a) => a.id === exportAsset) || assets[0] || kit.logoUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={(assets.find((a) => a.id === exportAsset) || assets[0])?.url || kit.logoUrl} alt="" className="max-h-[80vh] w-full object-contain" />
            ) : <p className="p-10 text-sm text-muted">Upload a logo or brand asset to preview it here.</p>}
            <div className="flex items-center justify-between gap-3 border-t border-line p-3 text-sm">
              <span className="font-display font-bold text-ink">{kit.name}</span>
              <span className="truncate text-xs text-muted">{kit.tagline}</span>
              <span className="flex gap-1">{kit.colors.map((c) => <span key={c.hex + c.role} className="h-4 w-4 rounded" style={{ background: c.hex }} title={`${c.role} ${c.hex}`} />)}</span>
            </div>
          </div>
        </div>
      )}

      {guideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setGuideOpen(false)} />
          <div className="relative w-full max-w-lg rounded-2xl border border-line bg-elevated p-5 shadow-2xl">
            <button type="button" onClick={() => setGuideOpen(false)} className="absolute right-4 top-4 text-faint hover:text-ink"><X className="h-4 w-4" /></button>
            <h3 className="font-display text-lg font-semibold text-ink">{kit.name} — Brand Guidelines</h3>
            <p className="text-xs text-muted">{kit.tagline}</p>
            <div className="mt-4 space-y-3 text-sm">
              <div><p className="text-[11px] uppercase tracking-wider text-faint">Category · Voice</p><p className="text-ink-soft">{kit.category} · {kit.voice}</p></div>
              <div><p className="text-[11px] uppercase tracking-wider text-faint">Colours</p>
                <div className="mt-1 flex flex-wrap gap-2">{kit.colors.map((c) => <span key={c.hex + c.role} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-xs text-ink-soft"><span className="h-3.5 w-3.5 rounded" style={{ background: c.hex }} />{c.role} {c.hex}</span>)}</div>
              </div>
              <div><p className="text-[11px] uppercase tracking-wider text-faint">Fonts</p><p className="text-ink-soft">{kit.fonts.map((f) => `${f.name} (${f.role})`).join(", ") || "—"}</p></div>
              <div><p className="text-[11px] uppercase tracking-wider text-faint">Logo</p><p className="text-ink-soft">{kit.logoUrl ? "Uploaded — stamped on exports when “Stamp brand logo” is on." : "Not uploaded yet."}</p></div>
            </div>
            <button type="button" onClick={() => {
              const txt = [`${kit.name} — Brand Guidelines`, kit.tagline, "", `Category: ${kit.category}`, `Voice: ${kit.voice}`, "", "Colours:", ...kit.colors.map((c) => `  ${c.role}: ${c.hex}`), "", "Fonts:", ...kit.fonts.map((f) => `  ${f.role}: ${f.name}`)].join("\n");
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" }));
              a.download = `${kit.name.replace(/[^\w-]+/g, "_") || "brand"}-guidelines.txt`;
              a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            }} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo px-4 py-2 text-sm font-semibold text-white"><Download className="h-4 w-4" /> Download guidelines</button>
          </div>
        </div>
      )}
    </div>
  );
}

function HeaderBtn({ Icon, children, onClick }: { Icon: typeof Images; children: React.ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink-soft hover:border-brand/40"><Icon className="h-4 w-4" /> {children}</button>;
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex items-center gap-3 text-xs"><span className="w-28 shrink-0 text-muted">{label}</span><span className="flex-1">{children}</span></label>;
}
