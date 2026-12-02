"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Upload, Palette as PaletteIcon, Type, Image as ImageIcon, Layers, Download } from "lucide-react";
import { cn } from "@/lib/cn";

interface Color { hex: string; role: string }
interface Font { name: string; role: string }
interface Kit {
  name: string; tagline: string; category: string; voice: string;
  logoAssetId: string | null; logoUrl: string; colors: Color[]; fonts: Font[];
}
interface Asset { id: string; name: string; url: string; kind: string }

const FORMATS = [
  { key: "16:9", label: "YouTube 16:9" },
  { key: "9:16", label: "Reel 9:16" },
  { key: "1:1", label: "Square 1:1" },
  { key: "4:5", label: "Feed 4:5" },
];

export default function BrandPage() {
  const logoRef = useRef<HTMLInputElement>(null);
  const [kit, setKit] = useState<Kit | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [exportAsset, setExportAsset] = useState("");
  const [formats, setFormats] = useState<string[]>(["16:9", "9:16", "1:1"]);
  const [applyLogo, setApplyLogo] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [outputs, setOutputs] = useState<{ format: string; url: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadKit = useCallback(async () => {
    const r = await fetch("/api/brand");
    if (r.ok) setKit((await r.json()).kit);
  }, []);
  const loadAssets = useCallback(async () => {
    const r = await fetch("/api/assets");
    if (r.ok) {
      const d = await r.json();
      setAssets(d.items);
      setExportAsset((s) => s || d.items[0]?.id || "");
    }
  }, []);
  useEffect(() => { loadKit(); loadAssets(); }, [loadKit, loadAssets]);

  async function save(patch: Partial<Kit>) {
    if (!kit) return;
    setSaving(true);
    const r = await fetch("/api/brand", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...kit, ...patch }),
    });
    if (r.ok) {
      setKit((await r.json()).kit);
      setSavedAt(true);
      setTimeout(() => setSavedAt(false), 1500);
    }
    setSaving(false);
  }

  async function uploadLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "logo");
    fd.append("name", "Brand logo");
    const r = await fetch("/api/assets", { method: "POST", body: fd });
    if (r.ok) {
      const d = await r.json();
      await loadAssets();
      await save({ logoAssetId: d.asset.id });
    }
    if (logoRef.current) logoRef.current.value = "";
  }

  async function runExport() {
    if (!exportAsset || !formats.length) return;
    setExporting(true);
    setError(null);
    setOutputs([]);
    try {
      const r = await fetch("/api/brand/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId: exportAsset, formats, applyLogo }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Export failed");
      setOutputs(d.outputs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  if (!kit) {
    return <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Brand Studio</h1>
          <p className="mt-1.5 text-sm text-muted">Your brand identity, applied across every image, video and ad.</p>
        </div>
        <button
          onClick={() => save({})}
          disabled={saving}
          className="btn-sheen inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light to-indigo px-5 text-sm font-medium text-white"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {savedAt ? "Saved" : "Save brand kit"}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Identity + logo */}
        <div className="card p-5">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink"><ImageIcon className="h-4 w-4 text-brand-light" /> Brand identity</p>
          <div className="flex items-start gap-4">
            <button
              onClick={() => logoRef.current?.click()}
              className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-surface text-faint hover:border-brand/40"
            >
              {kit.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={kit.logoUrl} alt="logo" className="h-full w-full object-contain p-2" />
              ) : (
                <div className="text-center text-xs"><Upload className="mx-auto mb-1 h-5 w-5" />Logo</div>
              )}
            </button>
            <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} className="hidden" />
            <div className="flex-1 space-y-2">
              <Field label="Brand name" value={kit.name} onChange={(v) => setKit({ ...kit, name: v })} />
              <Field label="Tagline" value={kit.tagline} onChange={(v) => setKit({ ...kit, tagline: v })} />
              <Field label="Category" value={kit.category} onChange={(v) => setKit({ ...kit, category: v })} />
            </div>
          </div>
        </div>

        {/* Colours */}
        <div className="card p-5">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink"><PaletteIcon className="h-4 w-4 text-brand-light" /> Brand colours</p>
          <div className="flex flex-wrap gap-3">
            {kit.colors.map((c, i) => (
              <div key={i} className="text-center">
                <label className="block h-14 w-14 cursor-pointer overflow-hidden rounded-xl border border-line" style={{ background: c.hex }}>
                  <input
                    type="color"
                    value={c.hex.length === 7 ? c.hex : "#8b5cf6"}
                    onChange={(e) => {
                      const colors = [...kit.colors];
                      colors[i] = { ...c, hex: e.target.value };
                      setKit({ ...kit, colors });
                    }}
                    className="h-full w-full cursor-pointer opacity-0"
                  />
                </label>
                <p className="mt-1 text-[10px] text-faint">{c.role}</p>
                <p className="text-[10px] text-muted">{c.hex}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-ink"><Type className="h-4 w-4 text-brand-light" /> Fonts</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {kit.fonts.map((f, i) => (
              <span key={i} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink-soft">
                {f.name} <span className="text-faint">· {f.role}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-format export */}
      <div className="card p-5">
        <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink"><Layers className="h-4 w-4 text-brand-light" /> Multi-format export</p>
        <p className="mb-4 text-sm text-muted">Pick an image and render it to platform-ready sizes, optionally stamped with your logo.</p>

        {assets.length === 0 ? (
          <p className="text-sm text-muted">Upload or generate an image first (in Assets or the Product Studio).</p>
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {assets.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setExportAsset(a.id)}
                  className={cn("h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2", exportAsset === a.id ? "border-brand" : "border-transparent")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {FORMATS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFormats((p) => (p.includes(f.key) ? p.filter((x) => x !== f.key) : [...p, f.key]))}
                  className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium", formats.includes(f.key) ? "border-brand/50 bg-brand/15 text-brand-light" : "border-line text-muted")}
                >
                  {f.label}
                </button>
              ))}
              <label className="ml-2 inline-flex items-center gap-1.5 text-xs text-muted">
                <input type="checkbox" checked={applyLogo} onChange={(e) => setApplyLogo(e.target.checked)} /> Stamp logo
              </label>
              <button
                onClick={runExport}
                disabled={exporting || !exportAsset || !formats.length}
                className="btn-sheen ml-auto inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light to-indigo px-4 text-sm font-medium text-white disabled:opacity-50"
              >
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />} Export
              </button>
            </div>
          </>
        )}
        {error && <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        {outputs.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {outputs.map((o) => (
              <div key={o.url} className="card overflow-hidden p-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={o.url} alt={o.format} className="aspect-square w-full object-cover" />
                <div className="flex items-center justify-between p-2 text-xs">
                  <span className="text-ink-soft">{o.format}</span>
                  <a href={o.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-light"><Download className="h-3 w-3" /></a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50"
      />
    </div>
  );
}
