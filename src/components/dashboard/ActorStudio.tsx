"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  UserSquare2, Upload, Loader2, AlertCircle, Mic, Clapperboard, Video, LayoutGrid, AudioLines,
  Users as UsersIcon, Sparkles, FileText, PencilLine, Play, Maximize2, Volume2,
  ListPlus, FolderPlus, CheckCircle2,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setCredits } from "@/store/slices/authSlice";
import type { Generation } from "@/store/slices/studioSlice";
import { cn } from "@/lib/cn";

interface Asset { id: string; name: string; url: string }
interface Clone { id: string; name: string; status: string }

const narrationSeconds = (t: string) => Math.max(2, Math.ceil(t.trim().split(/\s+/).filter(Boolean).length / 2.5));

const ACTIONS = [
  { label: "Create Talking Video", Icon: Video, target: "actor-generate" },
  { label: "Avatar Library", Icon: LayoutGrid, target: "actor-library" },
  { label: "Voice Studio", Icon: Mic, href: "/dashboard/audio" },
  { label: "Lip-Sync", Icon: AudioLines, target: "actor-lipsync" },
  { label: "My Actors", Icon: UsersIcon, href: "/dashboard/characters" },
];
const SCRIPT_TEMPLATES = [
  { name: "Product promo", text: "Meet {X} — the easiest way to look and feel your best. It's made with quality ingredients, it works fast, and thousands of happy customers already love it. Try {X} today and see the difference for yourself!" },
  { name: "Offer / sale", text: "Big news! For a limited time, {X} is available at a special price. Don't miss out — order now and enjoy free delivery on your first purchase." },
  { name: "Explainer", text: "Here's how {X} works. Step one: sign up in seconds. Step two: choose what you need. Step three: relax while we take care of the rest. It's that simple." },
  { name: "Testimonial", text: "I was skeptical at first, but {X} honestly changed my routine. It's simple, it works, and I'd recommend it to anyone. Give it a try!" },
  { name: "Welcome / intro", text: "Hi, and welcome! I'm here to show you everything {X} can do for you. Stick around — in the next minute you'll see why so many people choose us." },
];
const FILTERS = ["All", "Realistic", "AI Avatar", "Presenter", "Lifestyle", "Business"];
const ROLES = ["Presenter", "Business", "Presenter", "Lifestyle", "Global", "Expert", "Commercial", "Lifestyle", "Corporate", "Creator"];
const EXPR = ["Default", "Happy", "Confident", "Excited", "Serious", "Explaining", "Promotional", "Friendly"];
const SCENES = ["Studio", "Home", "Office", "Store", "Outdoor", "Custom"];
const LANGS = ["English", "Hindi", "Spanish", "Arabic", "French"];
const TONES = ["Friendly & Convincing", "Professional", "Energetic", "Calm & Trustworthy"];
const DURS = ["Auto (from script)", "15 seconds", "30 seconds", "60 seconds"];
const ASPECTS = ["16:9 (YouTube/Ads)", "9:16 (Reels/Shorts)", "1:1 (Feed)"];
const RESES = ["480p", "720p (HD)", "1080p (Full HD)"];
const FPS = ["24 FPS", "30 FPS", "60 FPS"];
const VSTYLE = ["Product Ad", "Explainer", "Testimonial", "Announcement"];
const CAMERA = ["Medium Close-up", "Close-up", "Wide", "Dynamic"];
const LIGHT = ["Soft Professional", "Natural", "Studio", "Dramatic"];
const OUTPUT = ["Video (MP4)", "Video + Captions"];

export function ActorStudio() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const fileRef = useRef<HTMLInputElement>(null);

  const [avatars, setAvatars] = useState<Asset[]>([]);
  const [selected, setSelected] = useState("");
  const [clones, setClones] = useState<Clone[]>([]);
  const [cloneId, setCloneId] = useState("");
  const [filter, setFilter] = useState("All");
  const [scriptTab, setScriptTab] = useState<"ai" | "template" | "manual">("manual");
  const [topic, setTopic] = useState({ what: "", benefit: "", cta: "" });
  const previewRef = useRef<HTMLDivElement>(null);
  const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  function writeScript() {
    const what = topic.what.trim();
    if (what.length < 2) return setError("Tell us what the presenter is talking about.");
    const lines = [
      `Hi there! Let me tell you about ${what}.`,
      topic.benefit.trim() ? `${topic.benefit.trim().replace(/[.!]*$/, "")}.` : `It's simple to use, it delivers real results, and people love it.`,
      `That's why so many people are choosing ${what} every day.`,
      topic.cta.trim() ? `${topic.cta.trim().replace(/[.!]*$/, "")}!` : `Try it today — you'll be glad you did!`,
    ];
    setScript(lines.join(" ").slice(0, 1000)); setError(null); setScriptTab("manual");
  }
  const [script, setScript] = useState("GlowDerm Face Cream gives you deep hydration, skin repair and a natural healthy glow. For soft, smooth and radiant skin, choose GlowDerm today!");
  const [lang, setLang] = useState("English");
  const [tone, setTone] = useState(TONES[0]);
  const [speed, setSpeed] = useState(1);
  const [expr, setExpr] = useState("Default");
  const [scene, setScene] = useState("Studio");
  const [lipSync, setLipSync] = useState(true);
  const [naturalExpr, setNaturalExpr] = useState(true);
  const [headMove, setHeadMove] = useState(true);
  const [handGest, setHandGest] = useState(true);
  const [dur, setDur] = useState(DURS[0]);
  const [aspect, setAspect] = useState(ASPECTS[0]);
  const [resolution, setResolution] = useState("1080p (Full HD)");
  const [fps, setFps] = useState(FPS[1]);
  const [vStyle, setVStyle] = useState(VSTYLE[0]);
  const [camera, setCamera] = useState(CAMERA[0]);
  const [light, setLight] = useState(LIGHT[0]);
  const [output, setOutput] = useState(OUTPUT[0]);

  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Generation | null>(null);
  const [quote, setQuote] = useState<{ credits: number; demo: boolean } | null>(null);

  const selAsset = avatars.find((a) => a.id === selected);

  const load = useCallback(async () => {
    const [a, c] = await Promise.all([fetch("/api/assets?kind=reference"), fetch("/api/clone")]);
    if (a.ok) {
      const d = await a.json();
      const want = new URLSearchParams(window.location.search).get("avatar");
      setAvatars(d.items);
      setSelected((s) => s || (want && d.items.some((x: Asset) => x.id === want) ? want : d.items[0]?.id || ""));
    }
    if (c.ok) setClones((await c.json()).items.filter((x: Clone) => x.status === "active"));
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const units = narrationSeconds(script || "x");
    fetch(`/api/estimate?task=avatar&units=${units}`).then((r) => r.json())
      .then((d) => setQuote(d.credits != null ? d : null)).catch(() => {});
  }, [script, user?.plan]);

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true); setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("kind", "reference");
      fd.append("name", file.name.replace(/\.[^.]+$/, "")); fd.append("source", "owned"); fd.append("consent", "true");
      const r = await fetch("/api/assets", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Upload failed");
      await load(); setSelected(d.asset.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Upload failed"); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  const canGo = !busy && selected && script.trim().length >= 3;

  async function generate() {
    if (!canGo) { if (!selected) return setError("Pick or upload a presenter photo first."); if (script.trim().length < 3) return setError("Write a script first."); return; }
    setBusy(true); setError(null); setResult(null);
    try {
      const realRes = resolution.startsWith("480") ? "480p" : resolution.startsWith("720") ? "720p" : "1080p";
      const r = await fetch("/api/studio/actor", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarAssetId: selected, script, cloneId: cloneId || undefined, resolution: realRes, idempotencyKey: crypto.randomUUID() }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Generation failed");
      dispatch(setCredits(d.credits));
      setResult(d.generation);
    } catch (err) { setError(err instanceof Error ? err.message : "Generation failed"); }
    finally { setBusy(false); }
  }

  const cost = quote?.credits ?? 0;
  // Build the actor grid: real uploaded avatars first, upload slots after (min 10 cells).
  const cells = Array.from({ length: Math.max(10, avatars.length + 1) }, (_, i) => avatars[i] || null).slice(0, 10);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-light to-indigo text-white"><UserSquare2 className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">AI Actor Studio – Talking Avatars &amp; Presenters</h1>
            <p className="text-sm text-muted">Create professional presenter videos with AI actors, avatars, voice and lip-sync.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ACTIONS.map((a, i) => a.href ? (
            <Link key={a.label} href={a.href} className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink-soft transition-colors hover:border-brand/40">
              <a.Icon className="h-4 w-4" /> {a.label}
            </Link>
          ) : (
            <button key={a.label} type="button" onClick={() => goTo(a.target!)} className={cn("inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors",
              i === 0 ? "bg-gradient-to-r from-brand-light to-indigo text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.9)]" : "border border-line bg-surface text-ink-soft hover:border-brand/40")}>
              <a.Icon className="h-4 w-4" /> {a.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* ===== Left: actor + script ===== */}
        <div className="space-y-4">
          <div id="actor-library" className="card scroll-mt-20 p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">1. Choose Actor / Avatar</p>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button key={f} onClick={() => setFilter(f)} className={cn("rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors",
                  filter === f ? "bg-brand/20 text-ink ring-1 ring-brand/40" : "border border-line bg-surface text-muted hover:text-ink-soft")}>{f}</button>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {cells.map((a, i) => a ? (
                <button key={a.id} onClick={() => setSelected(a.id)} className={cn("relative overflow-hidden rounded-xl border-2 text-left transition-all", selected === a.id ? "border-brand" : "border-transparent hover:border-line")}>
                  <span className="block aspect-[3/4] bg-base">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={a.url} alt={a.name} className="h-full w-full object-cover" /></span>
                  {selected === a.id && <CheckCircle2 className="absolute right-1 top-1 h-4 w-4 text-brand-light" />}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1 pt-4"><span className="block truncate text-[10px] font-semibold text-white">{a.name}</span><span className="block text-[8px] text-white/70">{ROLES[i % ROLES.length]}</span></span>
                </button>
              ) : (
                <button key={`u${i}`} onClick={() => fileRef.current?.click()} className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-faint hover:border-brand/40 hover:text-brand-light">
                  <Upload className="h-4 w-4" /><span className="text-[8px]">Add actor</span>
                </button>
              ))}
            </div>
            <button onClick={() => fileRef.current?.click()} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface py-2 text-xs font-medium text-ink-soft hover:border-brand/40">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UsersIcon className="h-4 w-4" />} Upload presenter photo
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={onUpload} className="hidden" />
          </div>

          <div className="card p-4">
            <p className="mb-2.5 text-sm font-semibold text-ink-soft">2. Script / Dialogue</p>
            <div className="mb-2 flex gap-2">
              <MiniTab active={scriptTab === "ai"} onClick={() => setScriptTab("ai")} Icon={Sparkles}>AI Generate Script</MiniTab>
              <MiniTab active={scriptTab === "template"} onClick={() => setScriptTab("template")} Icon={FileText}>Use Template</MiniTab>
              <MiniTab active={scriptTab === "manual"} onClick={() => setScriptTab("manual")} Icon={PencilLine}>Write Manually</MiniTab>
            </div>
            {scriptTab === "ai" && (
              <div className="mb-2 space-y-1.5 rounded-xl border border-line bg-surface/50 p-2.5">
                <input value={topic.what} onChange={(e) => setTopic({ ...topic, what: e.target.value.slice(0, 120) })} placeholder="What is it about? e.g. GlowDerm face cream" className="w-full rounded-lg border border-line bg-base/60 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand/50" />
                <input value={topic.benefit} onChange={(e) => setTopic({ ...topic, benefit: e.target.value.slice(0, 200) })} placeholder="Main benefit (optional)" className="w-full rounded-lg border border-line bg-base/60 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand/50" />
                <input value={topic.cta} onChange={(e) => setTopic({ ...topic, cta: e.target.value.slice(0, 120) })} placeholder="Call to action (optional) e.g. Order now with 20% off" className="w-full rounded-lg border border-line bg-base/60 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand/50" />
                <button type="button" onClick={writeScript} className="inline-flex items-center gap-1.5 rounded-lg bg-brand/20 px-3 py-1.5 text-[11px] font-semibold text-brand-light hover:bg-brand/30"><Sparkles className="h-3 w-3" /> Write script</button>
              </div>
            )}
            {scriptTab === "template" && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {SCRIPT_TEMPLATES.map((t) => (
                  <button key={t.name} type="button" onClick={() => { setScript(t.text.replaceAll("{X}", topic.what.trim() || "our product")); setScriptTab("manual"); }}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] text-ink-soft hover:border-brand/40">{t.name}</button>
                ))}
              </div>
            )}
            <textarea rows={4} value={script} onChange={(e) => setScript(e.target.value.slice(0, 1000))} className="w-full resize-none rounded-xl border border-line bg-base/60 p-3 text-sm leading-relaxed text-ink outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15" placeholder="Write what your presenter should say…" />
            <div className="mt-1 text-right text-[11px] text-faint">{script.length} / 1,000</div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card p-4">
              <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-ink-soft"><Mic className="h-4 w-4 text-brand-light" /> 3. Voice &amp; Language</p>
              <div className="space-y-2">
                <Field label="Language"><select value={lang} onChange={(e) => setLang(e.target.value)} className="sel">{LANGS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Voice">
                  <select value={cloneId} onChange={(e) => setCloneId(e.target.value)} className="sel">
                    <option value="">Default (Natural)</option>
                    {clones.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="Tone"><select value={tone} onChange={(e) => setTone(e.target.value)} className="sel">{TONES.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <div>
                  <p className="mb-1 text-[11px] text-muted">Speed <span className="float-right text-ink-soft">{speed.toFixed(1)}×</span></p>
                  <input type="range" min={0.5} max={2} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="w-full accent-[var(--color-brand)]" />
                </div>
              </div>
            </div>

            <div id="actor-lipsync" className="card scroll-mt-20 p-4">
              <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-ink-soft"><AudioLines className="h-4 w-4 text-brand-light" /> 4. Lip-Sync &amp; Expressions</p>
              <div className="space-y-1">
                <Switch on={lipSync} set={setLipSync}>Auto Lip-Sync</Switch>
                <Switch on={naturalExpr} set={setNaturalExpr}>Natural Expressions</Switch>
                <Switch on={headMove} set={setHeadMove}>Head Movement</Switch>
                <Switch on={handGest} set={setHandGest}>Hand Gestures (Auto)</Switch>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {EXPR.map((e) => (
                  <button key={e} onClick={() => setExpr(e)} className={cn("rounded-lg border px-1 py-1.5 text-[9px] font-medium transition-all", expr === e ? "border-brand/60 bg-brand/15 text-ink ring-1 ring-brand/40" : "border-line bg-surface text-muted hover:border-brand/30")}>{e}</button>
                ))}
              </div>
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-2.5 text-sm font-semibold text-ink-soft">5. Scene &amp; Background</p>
            <div className="flex flex-wrap gap-1.5">
              {SCENES.map((s) => (
                <button key={s} onClick={() => setScene(s)} className={cn("rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors", scene === s ? "bg-brand/20 text-ink ring-1 ring-brand/40" : "border border-line bg-surface text-muted hover:text-ink-soft")}>{s}</button>
              ))}
            </div>
            <div className="mt-2 flex gap-2 overflow-x-auto">
              {SCENES.slice(0, 5).map((s) => (
                <button key={s} type="button" onClick={() => setScene(s)} className={cn("flex h-16 w-24 shrink-0 items-end rounded-lg bg-gradient-to-br from-brand/15 to-indigo/5 p-1.5 text-[10px] text-ink-soft ring-1", scene === s ? "ring-brand" : "ring-line hover:ring-brand/40")}>{s}</button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card p-4">
              <p className="mb-2.5 text-sm font-semibold text-ink-soft">6. Video Settings</p>
              <div className="space-y-2">
                <Field label="Duration"><select value={dur} onChange={(e) => setDur(e.target.value)} className="sel">{DURS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Aspect Ratio"><select value={aspect} onChange={(e) => setAspect(e.target.value)} className="sel">{ASPECTS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Resolution"><select value={resolution} onChange={(e) => setResolution(e.target.value)} className="sel">{RESES.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Frame Rate"><select value={fps} onChange={(e) => setFps(e.target.value)} className="sel">{FPS.map((x) => <option key={x}>{x}</option>)}</select></Field>
              </div>
            </div>
            <div className="card p-4">
              <p className="mb-2.5 text-sm font-semibold text-ink-soft">7. Style &amp; Output</p>
              <div className="space-y-2">
                <Field label="Video Style"><select value={vStyle} onChange={(e) => setVStyle(e.target.value)} className="sel">{VSTYLE.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Camera"><select value={camera} onChange={(e) => setCamera(e.target.value)} className="sel">{CAMERA.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Lighting"><select value={light} onChange={(e) => setLight(e.target.value)} className="sel">{LIGHT.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Output"><select value={output} onChange={(e) => setOutput(e.target.value)} className="sel">{OUTPUT.map((x) => <option key={x}>{x}</option>)}</select></Field>
              </div>
            </div>
          </div>
        </div>

        {/* ===== Right: preview + actions ===== */}
        <div className="space-y-4">
          <div id="actor-generate" className="card scroll-mt-20 p-4">
            <div ref={previewRef} className="relative aspect-video overflow-hidden rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line">
              {result?.outputs?.[0] ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video src={result.outputs[0]} controls className="h-full w-full object-cover" />
              ) : selAsset ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selAsset.url} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-faint"><UserSquare2 className="h-10 w-10" /><span className="text-xs">Pick a presenter to preview your talking video</span></div>
              )}
              <span className="absolute right-3 top-3 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white">{resolution.startsWith("1080") ? "1080p" : resolution.startsWith("720") ? "720p" : "480p"}</span>
              {!result?.outputs?.[0] && (
                <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-lg bg-black/55 px-3 py-2 text-white">
                  <button type="button" onClick={generate} title="Generate to play" className="hover:text-brand-light"><Play className="h-4 w-4" /></button>
                  <span className="text-[11px]">0:00 / 0:{String(Math.min(59, narrationSeconds(script))).padStart(2, "0")}</span>
                  <span className="mx-2 h-1 flex-1 rounded-full bg-white/25" />
                  <Volume2 className="h-4 w-4 opacity-60" />
                  <button type="button" title="Fullscreen" onClick={() => { const el = previewRef.current; if (document.fullscreenElement) void document.exitFullscreen(); else void el?.requestFullscreen?.(); }} className="hover:text-brand-light"><Maximize2 className="h-4 w-4" /></button>
                </div>
              )}
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted">Estimated cost</span>
              <span className="font-display text-xl font-bold text-brand-light">≈ {cost.toLocaleString()} Credits</span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted">Talking avatar · {narrationSeconds(script)}s · lip-sync + voice{quote?.demo ? " · demo mode" : ""}</p>
          </div>

          <button onClick={generate} disabled={busy} className="btn-sheen flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light via-brand to-indigo py-4 text-sm font-bold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)] disabled:opacity-60">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Clapperboard className="h-5 w-5" />}
            <span>Generate Talking Video <span className="font-normal opacity-90">(≈ {cost.toLocaleString()} Credits)</span></span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/dashboard/projects" className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40"><ListPlus className="h-4 w-4" /> Add to Render Queue</Link>
            <Link href="/dashboard/projects" className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40"><FolderPlus className="h-4 w-4" /> Save to Project</Link>
          </div>

          {error && <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
          {result && (
            <div className="card p-3 text-xs text-muted"><CheckCircle2 className="mr-1 inline h-4 w-4 text-teal" /> Talking video ready{result.mock ? " (demo)" : ""} — saved to My Creations.</div>
          )}
          {user && <p className="text-[11px] text-faint">Balance: {user.credits.toLocaleString()} credits</p>}
        </div>
      </div>
    </div>
  );
}

function MiniTab({ active, onClick, Icon, children }: { active: boolean; onClick: () => void; Icon: typeof Mic; children: React.ReactNode }) {
  return <button onClick={onClick} className={cn("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors", active ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "border border-line bg-surface text-muted hover:text-ink-soft")}><Icon className="h-3 w-3" /> {children}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex items-center justify-between gap-2 text-[11px]"><span className="text-muted">{label}</span><span className="w-[58%]">{children}</span></label>;
}
function Switch({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button onClick={() => set(!on)} className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-[12px] text-ink-soft hover:bg-white/[0.03]">
      <span>{children}</span>
      <span className={cn("relative h-5 w-9 rounded-full transition-colors", on ? "bg-brand" : "bg-line")}><span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", on ? "left-[18px]" : "left-0.5")} /></span>
    </button>
  );
}
