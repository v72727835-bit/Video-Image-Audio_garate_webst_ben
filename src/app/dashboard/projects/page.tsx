"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Clapperboard, Video, ImageIcon, FileText, LayoutGrid, Layers, Sparkles, ScrollText,
  Shuffle, Zap, Crown, Upload, Maximize2, Play, Info, Clock,
  Mic, Music2, Captions, Loader2, AlertCircle, GripVertical, Film, ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/cn";

interface Scene { title: string; narration: string; prompt: string; camera: string; duration: number; image?: string; status?: string }
interface ProjectResp { id: string; title: string; scenes?: Scene[]; final?: { url?: string } | null }

const LENGTHS = [
  { label: "20 sec", seconds: 21, scenes: 3, secs: 7 },
  { label: "30 sec", seconds: 30, scenes: 5, secs: 6 },
  { label: "1 min", seconds: 64, scenes: 8, secs: 8 },
  { label: "5 min", seconds: 304, scenes: 38, secs: 8 },
  { label: "10 min", seconds: 600, scenes: 75, secs: 8 },
  { label: "20 min", seconds: 1200, scenes: 150, secs: 8 },
  { label: "30 min", seconds: 1800, scenes: 225, secs: 8 },
  { label: "1 hour", seconds: 3600, scenes: 450, secs: 8 },
];

const MODELS = [
  { k: "standard", name: "Standard", desc: "Fast & Low Cost", Icon: Zap, badge: "" },
  { k: "cinematic", name: "Cinematic 4K", desc: "High Quality", Icon: Sparkles, badge: "4K" },
  { k: "ultra", name: "Ultra 8K", desc: "Premium", Icon: Sparkles, badge: "8K" },
  { k: "promax", name: "Pro Max", desc: "Best Detail", Icon: Crown, badge: "" },
];
const toneFor: Record<string, string> = { standard: "upbeat", cinematic: "cinematic", ultra: "cinematic", promax: "dramatic" };

const ASPECTS = ["16:9 (YouTube, Ads)", "9:16 (Reels, Shorts)", "1:1 (Feed)", "4:5 (Portrait)"];
const RES = ["720p (HD)", "1080p (Full HD)", "4K (3840 × 2160)", "8K Ultra"];
const FPS = ["24 FPS", "30 FPS", "60 FPS"];
const V_STYLE = ["Cinematic Ad", "UGC / Authentic", "Explainer", "Product Demo", "Social Reel"];
const CAM = ["Commercial / Product", "Handheld", "Studio Static", "Dynamic Motion"];
const LIGHT = ["Soft Luxury", "Natural Daylight", "Studio", "Dramatic"];
const MOOD = ["Premium & Trustworthy", "Energetic", "Calm", "Bold"];

const ACTIONS = [
  { k: "create", label: "Create Video", Icon: Video },
  { k: "image", label: "Image to Video", Icon: ImageIcon },
  { k: "script", label: "Script to Video", Icon: FileText },
  { k: "template", label: "Template", Icon: LayoutGrid },
  { k: "batch", label: "Batch Generate", Icon: Layers },
];

export default function VideoStudioPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"prompt" | "guided">("prompt");
  const [prompt, setPrompt] = useState(
    "Create a 30 second cinematic ad for a premium face cream. Show the product, a presenter, glowing skin results, key benefits (hydration, repair, natural glow) and a strong call to action. Soft luxury lighting, modern look."
  );
  const [model, setModel] = useState("cinematic");
  const [lenIdx, setLenIdx] = useState(1);
  const [aspect, setAspect] = useState(ASPECTS[0]);
  const [res, setRes] = useState(RES[2]);
  const [fps, setFps] = useState(FPS[1]);
  const [vStyle, setVStyle] = useState(V_STYLE[0]);
  const [cam, setCam] = useState(CAM[0]);
  const [light, setLight] = useState(LIGHT[0]);
  const [mood, setMood] = useState(MOOD[0]);
  const [music, setMusic] = useState(true);
  const [captions, setCaptions] = useState(true);

  const [project, setProject] = useState<ProjectResp | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [busy, setBusy] = useState<"story" | "generate" | "draft" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [est, setEst] = useState<{ credits: number; demo: boolean; model: string } | null>(null);
  const [recent, setRecent] = useState<{ id: string; title: string }[]>([]);

  const len = LENGTHS[lenIdx];
  const aspectShort = aspect.split(" ")[0];

  useEffect(() => {
    fetch("/api/projects").then((r) => (r.ok ? r.json() : { items: [] })).then((d) =>
      setRecent((d.items || []).slice(0, 6).map((p: { id: string; title: string }) => ({ id: p.id, title: p.title })))
    ).catch(() => {});
  }, []);

  // live cost estimate
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/estimate?task=video&units=${len.seconds}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setEst({ credits: d.credits, demo: d.demo, model: d.model }))
        .catch(() => {});
    }, 300);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [len.seconds, model]);

  const voiceCr = 120;
  const lipCr = 80;
  const videoCr = est?.credits ?? len.seconds * 16;
  const totalCr = videoCr + (music ? voiceCr : 0) + lipCr;

  const buildBrief = useCallback(() => {
    const styleNote = `Style: ${vStyle}, ${cam}, ${light} lighting, ${mood} mood.`;
    return `${prompt.trim()}\n\n${styleNote}`;
  }, [prompt, vStyle, cam, light, mood]);

  const createProject = useCallback(async (): Promise<ProjectResp | null> => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brief: buildBrief(), tone: toneFor[model], aspectRatio: aspectShort,
        sceneCount: len.scenes, sceneSeconds: len.secs, music, captions,
      }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Could not create the project."); return null; }
    return data.project as ProjectResp;
  }, [buildBrief, model, aspectShort, len, music, captions]);

  async function genStoryboard() {
    if (prompt.trim().length < 10) return setError("Write a longer prompt first (at least 10 characters).");
    setBusy("story"); setError(null);
    const p = await createProject();
    setBusy(null);
    if (p) { setProject(p); setScenes(p.scenes || []); }
  }

  async function generate() {
    if (prompt.trim().length < 10) return setError("Write a longer prompt first.");
    setBusy("generate"); setError(null);
    const p = project || (await createProject());
    setBusy(null);
    if (p) router.push(`/dashboard/projects/${p.id}`);
  }

  async function saveDraft() {
    setBusy("draft"); setError(null);
    const p = await createProject();
    setBusy(null);
    if (p) { setProject(p); setScenes(p.scenes || []); }
  }

  let acc = 0;
  const timed = scenes.map((s) => { const start = acc; acc += s.duration; return { ...s, start, end: acc }; });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-light to-indigo text-white"><Clapperboard className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">AI Video Studio</h1>
            <p className="text-sm text-muted">Create professional product videos, ads and marketing content with AI.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ACTIONS.map((a, i) => (
            <button key={a.k} className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors",
              i === 0 ? "bg-gradient-to-r from-brand-light to-indigo text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.9)]" : "border border-line bg-surface text-ink-soft hover:border-brand/40"
            )}><a.Icon className="h-4 w-4" /> {a.label}</button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)_minmax(0,1.1fr)]">
        {/* ===== Create panel ===== */}
        <div className="card space-y-5 p-5">
          <div className="flex gap-2">
            <TabBtn active={tab === "prompt"} onClick={() => setTab("prompt")}>1. Create with AI Prompt</TabBtn>
            <TabBtn active={tab === "guided"} onClick={() => setTab("guided")}>Guided Workflow</TabBtn>
          </div>

          <div>
            <textarea
              rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value.slice(0, 1000))}
              className="w-full resize-none rounded-xl border border-line bg-base/60 p-3.5 text-sm leading-relaxed text-ink placeholder:text-faint outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
              placeholder="Describe the video you want to create…"
            />
            <div className="mt-1 flex justify-end text-[11px] text-faint">{prompt.length} / 1,000</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <MiniBtn Icon={Sparkles}>Improve Prompt</MiniBtn>
              <MiniBtn Icon={ScrollText}>Script with AI</MiniBtn>
              <MiniBtn Icon={Clapperboard} onClick={genStoryboard} loading={busy === "story"}>Storyboard</MiniBtn>
              <MiniBtn Icon={Shuffle}>Ad Variations</MiniBtn>
            </div>
          </div>

          {/* Model */}
          <div>
            <p className="mb-2 text-sm font-semibold text-ink-soft">2. Choose Model <span className="text-faint">(Provider)</span></p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {MODELS.map((m) => (
                <button key={m.k} onClick={() => setModel(m.k)} className={cn(
                  "relative flex flex-col items-center gap-1 rounded-xl border p-3 text-center transition-all",
                  model === m.k ? "border-brand/60 bg-brand/15 ring-1 ring-brand/40" : "border-line bg-surface hover:border-brand/30"
                )}>
                  {m.badge ? <span className="absolute left-2 top-2 rounded bg-brand/30 px-1 text-[9px] font-bold text-brand-light">{m.badge}</span> : <m.Icon className="h-4 w-4 text-brand-light" />}
                  <span className="mt-2 text-[13px] font-semibold text-ink">{m.name}</span>
                  <span className="text-[10px] text-muted">{m.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Settings + Style */}
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2.5">
              <p className="text-sm font-semibold text-ink-soft">3. Video Settings</p>
              <Field label="Duration"><select value={lenIdx} onChange={(e) => setLenIdx(Number(e.target.value))} className="sel">{LENGTHS.map((l, i) => <option key={l.label} value={i}>{l.label}</option>)}</select></Field>
              <Field label="Aspect Ratio"><select value={aspect} onChange={(e) => setAspect(e.target.value)} className="sel">{ASPECTS.map((a) => <option key={a}>{a}</option>)}</select></Field>
              <Field label="Resolution"><select value={res} onChange={(e) => setRes(e.target.value)} className="sel">{RES.map((r) => <option key={r}>{r}</option>)}</select></Field>
              <Field label="Frame Rate"><select value={fps} onChange={(e) => setFps(e.target.value)} className="sel">{FPS.map((f) => <option key={f}>{f}</option>)}</select></Field>
            </div>
            <div className="space-y-2.5">
              <p className="text-sm font-semibold text-ink-soft">4. Style & Scene</p>
              <Field label="Video Style"><select value={vStyle} onChange={(e) => setVStyle(e.target.value)} className="sel">{V_STYLE.map((v) => <option key={v}>{v}</option>)}</select></Field>
              <Field label="Camera Style"><select value={cam} onChange={(e) => setCam(e.target.value)} className="sel">{CAM.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Lighting"><select value={light} onChange={(e) => setLight(e.target.value)} className="sel">{LIGHT.map((l) => <option key={l}>{l}</option>)}</select></Field>
              <Field label="Mood"><select value={mood} onChange={(e) => setMood(e.target.value)} className="sel">{MOOD.map((m) => <option key={m}>{m}</option>)}</select></Field>
            </div>
          </div>

          {/* Assets */}
          <div>
            <p className="mb-2 text-sm font-semibold text-ink-soft">5. Add Assets <span className="text-faint">(Optional)</span></p>
            <div className="flex items-center gap-2">
              <Link href="/dashboard/product" className="flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-faint hover:border-brand/40 hover:text-brand-light">
                <Upload className="h-4 w-4" /><span className="text-[10px]">Upload</span>
              </Link>
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-16 w-16 shrink-0 rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line" />)}
              <button className="flex h-16 w-10 items-center justify-center rounded-xl border border-line text-faint">···</button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Toggle on={music} onClick={() => setMusic((v) => !v)} icon={<Music2 className="h-3.5 w-3.5" />}>Music bed</Toggle>
            <Toggle on={captions} onClick={() => setCaptions((v) => !v)} icon={<Captions className="h-3.5 w-3.5" />}>Captions</Toggle>
          </div>
        </div>

        {/* ===== Storyboard ===== */}
        <div className="card flex flex-col p-5">
          <p className="mb-3 text-sm font-semibold text-ink-soft">6. Storyboard <span className="text-faint">(Auto-generated)</span></p>
          {busy === "story" ? (
            <div className="flex flex-1 items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>
          ) : timed.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line py-12 text-center">
              <Clapperboard className="h-7 w-7 text-faint" />
              <p className="max-w-[200px] text-xs text-muted">Write a prompt, then hit <b className="text-ink-soft">Storyboard</b> to auto-plan your scenes.</p>
              <button onClick={genStoryboard} className="rounded-lg bg-brand/20 px-3 py-1.5 text-xs font-semibold text-brand-light hover:bg-brand/30">Generate storyboard</button>
            </div>
          ) : (
            <div className="space-y-2 overflow-y-auto pr-1" style={{ maxHeight: 520 }}>
              {timed.map((s, i) => (
                <div key={i} className="flex items-center gap-2.5 rounded-xl border border-line bg-surface/50 p-2">
                  <GripVertical className="h-4 w-4 shrink-0 text-faint" />
                  <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-base">
                    {s.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.image} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center"><Film className="h-4 w-4 text-faint" /></div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold text-ink">Scene {i + 1} <span className="font-normal text-faint">({s.start}–{s.end}s)</span></p>
                    <p className="truncate text-[11px] text-muted">{s.narration}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ===== Preview + cost ===== */}
        <div className="space-y-4">
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-soft">Preview <span className="text-faint">({res.includes("4K") ? "4K" : res.includes("8K") ? "8K" : "HD"})</span></p>
              <Maximize2 className="h-4 w-4 text-faint" />
            </div>
            <div className="relative aspect-video overflow-hidden rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line">
              {project?.final?.url ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video src={project.final.url} controls className="h-full w-full object-cover" />
              ) : scenes[0]?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={scenes[0].image} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-faint">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/40"><Play className="h-5 w-5 fill-current" /></span>
                  <span className="text-xs">Your rendered preview appears here</span>
                </div>
              )}
              <span className="absolute bottom-2 left-3 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">0:00 / 0:{String(Math.min(30, len.seconds)).padStart(2, "0")}</span>
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-soft">Estimated Cost & Credits <Info className="h-3.5 w-3.5 text-faint" /></p>
              <p className="font-display text-xl font-bold text-brand-light">≈ {totalCr.toLocaleString()}</p>
            </div>
            <p className="mt-0.5 text-[11px] text-muted">Calculation ({MODELS.find((m) => m.k === model)?.name}, {len.label}){est?.demo ? " · demo mode" : ""}</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <CostTile Icon={Film} label="Video" v={videoCr} />
              <CostTile Icon={Mic} label="Voice" v={music ? voiceCr : 0} />
              <CostTile Icon={Captions} label="Lip-Sync" v={lipCr} />
            </div>
            <p className="mt-3 flex items-center justify-between border-t border-line pt-2 text-[11px] text-muted">
              <span>Cost & Time Estimation</span>
              <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> ≈ {len.seconds <= 60 ? "3–6 min" : `${Math.ceil(len.scenes / 12)}–${Math.ceil(len.scenes / 6)} min`}</span>
            </p>
          </div>

          <div className="space-y-2">
            <button onClick={generate} disabled={!!busy} className="btn-sheen flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light via-brand to-indigo text-sm font-bold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)] disabled:opacity-60">
              {busy === "generate" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Clapperboard className="h-5 w-5" />}
              <span>Generate Video <span className="font-normal opacity-90">≈ {totalCr.toLocaleString()} Credits</span></span>
            </button>
            <button onClick={saveDraft} disabled={!!busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-medium text-ink-soft hover:border-brand/40 disabled:opacity-60">
              {busy === "draft" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Save as Draft
            </button>
            <Link href="/dashboard/projects" className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-medium text-ink-soft hover:border-brand/40">
              <Layers className="h-4 w-4" /> Render Queue ({recent.length})
            </Link>
          </div>

          {error && <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger"><AlertCircle className="h-4 w-4" /> {error}</p>}
        </div>
      </div>

      {/* ===== Timeline ===== */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex gap-2">
            <TabBtn active onClick={() => {}}>Timeline</TabBtn>
            <TabBtn active={false} onClick={() => {}}>Edit</TabBtn>
          </div>
          <div className="flex items-center gap-2 text-faint">
            <Play className="h-4 w-4" /><span className="text-xs">0:00 / 0:{String(Math.min(30, len.seconds)).padStart(2, "0")}</span>
          </div>
        </div>
        <div className="space-y-2">
          {[{ label: "Video (Scenes)", clips: timed.length || len.scenes, color: "from-brand/40 to-indigo/30" },
            { label: "Voiceover", wave: true, color: "from-fuchsia/40 to-pink/30" },
            { label: "Music (BGM)", wave: true, color: "from-teal/40 to-cyan/30" },
            { label: "Text / Captions", chips: true, color: "from-sky/30 to-brand/20" }].map((t) => (
            <div key={t.label} className="flex items-center gap-3">
              <span className="w-28 shrink-0 text-[11px] text-muted">{t.label}</span>
              <div className="flex h-9 flex-1 items-center gap-1 overflow-hidden rounded-lg bg-base/60 p-1">
                {t.clips ? Array.from({ length: Math.min(8, t.clips) }).map((_, i) => <span key={i} className={cn("h-full flex-1 rounded bg-gradient-to-r ring-1 ring-white/5", t.color)} />)
                  : t.chips ? ["Face Cream", "Hydrates", "Visible Glow", "Order Today"].map((c) => <span key={c} className="flex h-full flex-1 items-center justify-center rounded bg-surface px-2 text-[9px] text-muted ring-1 ring-line">{c}</span>)
                  : <span className={cn("h-5 w-full rounded bg-gradient-to-r", t.color)} style={{ maskImage: "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 4px)", WebkitMaskImage: "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 4px)" }} />}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent projects strip */}
      {recent.length > 0 && (
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold text-ink-soft">My Projects</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {recent.map((p) => (
              <Link key={p.id} href={`/dashboard/projects/${p.id}`} className="inline-flex max-w-[220px] items-center gap-2 truncate rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-soft hover:border-brand/40">
                <Film className="h-3.5 w-3.5 shrink-0 text-faint" /> <span className="truncate">{p.title}</span> <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className={cn("rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors", active ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "border border-line bg-surface text-muted hover:text-ink-soft")}>{children}</button>;
}
function MiniBtn({ Icon, children, onClick, loading }: { Icon: typeof Zap; children: React.ReactNode; onClick?: () => void; loading?: boolean }) {
  return <button onClick={onClick} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/40 hover:text-ink-soft disabled:opacity-60">{loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />} {children}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex items-center justify-between gap-2 text-xs"><span className="text-muted">{label}</span><span className="w-[58%]">{children}</span></label>;
}
function CostTile({ Icon, label, v }: { Icon: typeof Zap; label: string; v: number }) {
  return <div className="rounded-xl border border-line bg-surface/50 p-2"><Icon className="mx-auto h-4 w-4 text-brand-light" /><p className="mt-1 text-[11px] font-semibold text-ink">{label}</p><p className="text-[10px] text-muted">{v} credits</p></div>;
}
function Toggle({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all", on ? "border-brand/50 bg-brand/15 text-ink" : "border-line text-muted hover:text-ink-soft")}>{icon} {children}</button>;
}
