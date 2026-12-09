"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Clapperboard, Video, ImageIcon, FileText, LayoutGrid, Layers, Sparkles, ScrollText,
  Shuffle, Zap, Upload, Maximize2, Play, Info, Clock, Undo2, X, Check, ExternalLink,
  Mic, Music2, Captions, Loader2, AlertCircle, GripVertical, Film, ChevronRight, Wand2,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { postAndWait } from "@/store/slices/studioSlice";
import { setCredits } from "@/store/slices/authSlice";
import { useAppDispatch } from "@/store/hooks";

interface Scene { title: string; narration: string; prompt: string; camera: string; duration: number; image?: string; status?: string }
interface ProjectResp { id: string; title: string; scenes?: Scene[]; final?: { url?: string } | null }
interface RecentProject { id: string; title: string; status: string; scenes: number; done: number; seconds: number; final: { url?: string } | null }
interface Asset { id: string; kind: string; name: string; url: string }
type Mode = "create" | "image" | "script" | "template" | "batch";
type Quality = "480p" | "720p" | "1080p";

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

/** Real render tiers — each maps to the resolution the video models actually produce. */
const MODELS: { k: Quality; name: string; desc: string; badge: string }[] = [
  { k: "480p", name: "Standard", desc: "480p · fast & low cost", badge: "SD" },
  { k: "720p", name: "HD", desc: "720p · recommended", badge: "HD" },
  { k: "1080p", name: "Full HD", desc: "1080p · best detail", badge: "FHD" },
];

const ASPECTS = [
  { v: "16:9", label: "16:9 (YouTube, Ads)" },
  { v: "9:16", label: "9:16 (Reels, Shorts)" },
  { v: "1:1", label: "1:1 (Feed)" },
];
const FPS = [24, 30];
const V_STYLE = ["Cinematic Ad", "UGC / Authentic", "Explainer", "Product Demo", "Social Reel"];
const CAM = ["Commercial / Product", "Handheld", "Studio Static", "Dynamic Motion"];
const LIGHT = ["Soft Luxury", "Natural Daylight", "Studio", "Dramatic"];
const MOOD = ["Premium & Trustworthy", "Energetic", "Calm", "Bold"];
const toneForMood: Record<string, string> = { "Premium & Trustworthy": "cinematic", Energetic: "upbeat", Calm: "calm", Bold: "dramatic" };
const PLATFORMS = [
  { label: "YouTube / Website", aspect: "16:9" },
  { label: "Instagram Reels / Shorts", aspect: "9:16" },
  { label: "Instagram / Facebook Feed", aspect: "1:1" },
];

const ACTIONS: { k: Mode; label: string; Icon: typeof Zap }[] = [
  { k: "create", label: "Create Video", Icon: Video },
  { k: "image", label: "Image to Video", Icon: ImageIcon },
  { k: "script", label: "Script to Video", Icon: FileText },
  { k: "template", label: "Template", Icon: LayoutGrid },
  { k: "batch", label: "Batch Generate", Icon: Layers },
];

const TEMPLATES = [
  { name: "Product Ad", hint: "30s · 16:9 · cinematic", prompt: "Create a 30 second cinematic ad for a premium skincare serum. Open on a dewy close-up of the bottle, show a model applying it, glowing skin results, key benefits and a clear call to action.", aspect: "16:9", len: 1, style: "Cinematic Ad", cam: "Commercial / Product", light: "Soft Luxury", mood: "Premium & Trustworthy" },
  { name: "Instagram Reel", hint: "20s · 9:16 · energetic", prompt: "A fast, energetic Instagram reel for a new sneaker drop. Quick cuts of the shoe on the street, close-ups of the sole, a skater landing a trick and a bold 'Shop now' ending.", aspect: "9:16", len: 0, style: "Social Reel", cam: "Dynamic Motion", light: "Natural Daylight", mood: "Energetic" },
  { name: "Real Estate Tour", hint: "1 min · 16:9 · calm", prompt: "A smooth real estate walkthrough of a modern 3-bedroom villa. Aerial approach, bright living room, open kitchen, master bedroom with a view, pool at sunset and contact details at the end.", aspect: "16:9", len: 2, style: "Cinematic Ad", cam: "Dynamic Motion", light: "Natural Daylight", mood: "Calm" },
  { name: "Restaurant Promo", hint: "30s · 9:16 · warm", prompt: "A mouth-watering promo for an Indian restaurant. Sizzling tandoor, butter chicken being plated, fresh naan, happy family dinner and a 'Book your table' call to action.", aspect: "9:16", len: 1, style: "Social Reel", cam: "Handheld", light: "Soft Luxury", mood: "Energetic" },
  { name: "App Launch", hint: "30s · 16:9 · explainer", prompt: "A clean explainer for a new budgeting app. Show a stressed user, the app's simple dashboard on a phone, savings growing over time and a 'Download free' ending.", aspect: "16:9", len: 1, style: "Explainer", cam: "Studio Static", light: "Studio", mood: "Premium & Trustworthy" },
  { name: "Fitness Motivation", hint: "20s · 9:16 · bold", prompt: "A bold fitness motivation clip. Early morning run in the city, heavy deadlift in a dark gym, sweat in slow motion, finishing with a 'Join today' message.", aspect: "9:16", len: 0, style: "Social Reel", cam: "Dynamic Motion", light: "Dramatic", mood: "Bold" },
  { name: "Travel Vlog", hint: "1 min · 16:9 · cinematic", prompt: "A cinematic travel film about Kerala. Houseboats on the backwaters at sunrise, tea gardens in Munnar, a Kathakali dancer, beach at Varkala and a peaceful sunset ending.", aspect: "16:9", len: 2, style: "Cinematic Ad", cam: "Dynamic Motion", light: "Natural Daylight", mood: "Calm" },
  { name: "Fashion Lookbook", hint: "30s · 9:16 · premium", prompt: "A premium fashion lookbook for a summer linen collection. Model walking through a sunlit courtyard, fabric details, three outfit changes and the brand name at the end.", aspect: "9:16", len: 1, style: "Cinematic Ad", cam: "Handheld", light: "Soft Luxury", mood: "Premium & Trustworthy" },
];

const VIDEO_DURATIONS = [4, 5, 8, 10, 12, 15];

function firstSentence(s: string) {
  return (s.split(/(?<=[.!?])\s+|\n/)[0] || s).replace(/^(create|make|generate)\s+(a|an)\s+/i, "").replace(/[.!?]+$/, "").slice(0, 160);
}

export default function VideoStudioPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [mode, setMode] = useState<Mode>("create");
  const [tab, setTab] = useState<"prompt" | "guided">("prompt");
  const [prompt, setPrompt] = useState(
    "Create a 30 second cinematic ad for a premium face cream. Show the product, a presenter, glowing skin results, key benefits (hydration, repair, natural glow) and a strong call to action. Soft luxury lighting, modern look."
  );
  const [undoPrompt, setUndoPrompt] = useState<string | null>(null);
  const [quality, setQuality] = useState<Quality>("720p");
  const [lenIdx, setLenIdx] = useState(1);
  const [aspect, setAspect] = useState("16:9");
  const [fps, setFps] = useState(24);
  const [vStyle, setVStyle] = useState(V_STYLE[0]);
  const [cam, setCam] = useState(CAM[0]);
  const [light, setLight] = useState(LIGHT[0]);
  const [mood, setMood] = useState(MOOD[0]);
  const [music, setMusic] = useState(true);
  const [captions, setCaptions] = useState(true);
  const [voice, setVoice] = useState(false);

  // guided workflow
  const [g, setG] = useState({ subject: "", audience: "", benefits: "", cta: "", platform: PLATFORMS[0].label });
  // script to video
  const [scriptText, setScriptText] = useState("");
  const [sceneSecs, setSceneSecs] = useState(6);
  // image to video
  const [assets, setAssets] = useState<Asset[]>([]);
  const [startAsset, setStartAsset] = useState<string>("");
  const [imgPrompt, setImgPrompt] = useState("Slow cinematic push-in, soft light moving across the product, subtle reflections");
  const [imgDur, setImgDur] = useState(5);
  const [imgAudio, setImgAudio] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [resultVideo, setResultVideo] = useState<string>("");
  // batch
  const [batchText, setBatchText] = useState("");
  const [batchRender, setBatchRender] = useState(false);
  const [batchOut, setBatchOut] = useState<{ prompt: string; id?: string; error?: string; rendering?: boolean }[]>([]);
  // modals
  const [variants, setVariants] = useState<{ name: string; prompt: string; style: string; aspect?: string }[] | null>(null);

  const [project, setProject] = useState<ProjectResp | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [busy, setBusy] = useState<"story" | "generate" | "draft" | "script" | "image" | "batch" | "edit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cost, setCost] = useState<{ video: number; voice: number; music: number; demo: boolean } | null>(null);
  const [recent, setRecent] = useState<RecentProject[]>([]);

  const previewRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<HTMLDivElement>(null);

  const len = LENGTHS[lenIdx];
  const tone = toneForMood[mood] || "cinematic";
  const scriptWords = scriptText.trim() ? scriptText.trim().split(/\s+/).length : 0;
  // seconds the render will cover, per mode
  const seconds = mode === "image" ? imgDur
    : mode === "script" ? Math.max(4, Math.round(scriptWords / 2.5))
    : scenes.length ? scenes.reduce((s, x) => s + x.duration, 0) : len.seconds;

  const flash = (t: string) => { setNotice(t); setError(null); setTimeout(() => setNotice((n) => (n === t ? null : n)), 4000); };

  const loadRecent = useCallback(() => {
    fetch("/api/projects").then((r) => (r.ok ? r.json() : { items: [] })).then((d) => setRecent((d.items || []).slice(0, 12))).catch(() => {});
  }, []);
  const loadAssets = useCallback(() => {
    fetch("/api/assets").then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setAssets((d.items || []).filter((a: Asset) => ["image", "product", "background", "logo"].includes(a.kind) || /\.(png|jpe?g|webp)$/i.test(a.url))))
      .catch(() => {});
  }, []);
  useEffect(() => { loadRecent(); loadAssets(); }, [loadRecent, loadAssets]);

  // live cost — the same estimate endpoint the server bills against
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const get = (q: string) => fetch(`/api/estimate?${q}`, { signal: ctrl.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const [v, vo, mu] = await Promise.all([
        get(`task=video&units=${seconds}&quality=${quality}${mode === "image" && imgAudio ? "&audio=1" : ""}`),
        mode !== "image" && (voice || mode === "script") ? get(`task=voice&units=${seconds}`) : null,
        mode !== "image" && music ? get(`task=music&units=${Math.min(600, seconds)}`) : null,
      ]);
      if (ctrl.signal.aborted) return;
      setCost({ video: v?.credits ?? 0, voice: vo?.credits ?? 0, music: mu?.credits ?? 0, demo: Boolean(v?.demo) });
    }, 300);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [seconds, quality, mode, voice, music, imgAudio]);

  const perVideo = cost ? cost.video + cost.voice + cost.music : 0;
  const batchCount = batchText.split("\n").map((l) => l.trim()).filter((l) => l.length >= 10).slice(0, 10).length;
  const totalCr = mode === "batch" ? perVideo * Math.max(1, batchCount) : perVideo;

  const buildBrief = useCallback((p: string) => `${p.trim()}\n\nStyle: ${vStyle}, ${cam}, ${light} lighting, ${mood} mood.`, [vStyle, cam, light, mood]);

  const createProject = useCallback(async (opts: { brief?: string; script?: string } = {}): Promise<ProjectResp | null> => {
    const brief = buildBrief(opts.brief ?? (opts.script ? firstSentence(opts.script) || "Script video" : prompt));
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brief, script: opts.script, tone, aspectRatio: aspect, quality, fps,
        sceneCount: len.scenes, sceneSeconds: opts.script ? sceneSecs : len.secs,
        music, captions, voice: voice || Boolean(opts.script),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setError(data.error || "Could not create the project."); return null; }
    return data.project as ProjectResp;
  }, [buildBrief, prompt, tone, aspect, quality, fps, len, sceneSecs, music, captions, voice]);

  /* ---------------- prompt tools ---------------- */

  function improvePrompt() {
    const p = prompt.trim();
    if (p.length < 10) return setError("Write a few words about your video first.");
    if (/Shot list:/i.test(p)) return flash("Your prompt is already improved — edit it or undo.");
    setUndoPrompt(p);
    const parts = [
      p.replace(/\s*$/, "").replace(/([^.!?])$/, "$1."),
      "Shot list: open with a strong visual hook in the first two seconds, show the subject clearly in a hero shot, add close-up details, show the result or benefit, and end on a clear call to action.",
      `Look: ${vStyle.toLowerCase()} style, ${cam.toLowerCase()} camera work, ${light.toLowerCase()} lighting, ${mood.toLowerCase()} mood.`,
      "Photorealistic, sharp focus, natural motion, consistent subject in every shot, no distorted hands or faces, no on-screen text artifacts.",
    ];
    setPrompt(parts.join(" ").slice(0, 1000));
    flash("Prompt improved — shot list, look and quality guidance added.");
  }

  async function scriptWithAI() {
    if (prompt.trim().length < 10) return setError("Write a longer prompt first (at least 10 characters).");
    setBusy("script"); setError(null);
    try {
      const res = await fetch("/api/projects/plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief: buildBrief(prompt), tone, sceneCount: len.scenes, sceneSeconds: len.secs }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not write the script.");
      setScriptText((d.scenes as Scene[]).map((s) => s.narration).join("\n\n"));
      setScenes(d.scenes);
      setSceneSecs(len.secs);
      setMode("script");
      flash("Script written — one paragraph per scene. Edit any line, then generate.");
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }

  async function genStoryboard() {
    const isScript = mode === "script";
    if (!isScript && prompt.trim().length < 10) return setError("Write a longer prompt first (at least 10 characters).");
    if (isScript && scriptText.trim().length < 10) return setError("Paste or write your script first.");
    setBusy("story"); setError(null);
    try {
      const res = await fetch("/api/projects/plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isScript
          ? { script: scriptText, tone, sceneSeconds: sceneSecs }
          : { brief: buildBrief(prompt), tone, sceneCount: len.scenes, sceneSeconds: len.secs }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not plan the storyboard.");
      setScenes(d.scenes);
      setProject(null);
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }

  function adVariations() {
    if (prompt.trim().length < 10) return setError("Write a prompt first, then make variations of it.");
    const subj = firstSentence(prompt);
    setVariants([
      { name: "Problem → Solution", style: "Explainer", prompt: `Open on a relatable everyday problem, then reveal ${subj} as the simple fix. Show the before and after clearly and end with a confident call to action.` },
      { name: "UGC Testimonial", style: "UGC / Authentic", aspect: "9:16", prompt: `Authentic handheld UGC-style video: a real customer talks to camera about ${subj}, shows it in daily use, shares one honest result and recommends it.` },
      { name: "Luxury Showcase", style: "Cinematic Ad", prompt: `Slow, premium showcase of ${subj}: macro details, elegant reflections, slow camera glides, rich textures and a refined brand ending.` },
      { name: "Fast-Cut Social", style: "Social Reel", aspect: "9:16", prompt: `High-energy social reel for ${subj}: one-second cuts, bold motion, trending transitions, a punchy hook in the first second and a 'Shop now' ending.` },
    ]);
  }

  function buildGuided() {
    if (g.subject.trim().length < 2) return setError("Tell us what the video is about (product, brand or topic).");
    const plat = PLATFORMS.find((p) => p.label === g.platform) || PLATFORMS[0];
    const text = [
      `Create a ${len.label} ${vStyle.toLowerCase()} video about ${g.subject.trim()}`,
      g.audience.trim() && `for ${g.audience.trim()}`,
    ].filter(Boolean).join(" ") + "."
      + (g.benefits.trim() ? ` Highlight: ${g.benefits.trim()}.` : "")
      + (g.cta.trim() ? ` End with the call to action: "${g.cta.trim()}".` : " End with a clear call to action.")
      + ` Made for ${plat.label}.`;
    setPrompt(text.slice(0, 1000));
    setAspect(plat.aspect);
    setTab("prompt");
    flash("Prompt built from your answers — review it, then generate.");
  }

  function applyTemplate(t: (typeof TEMPLATES)[number]) {
    setPrompt(t.prompt); setAspect(t.aspect); setLenIdx(t.len); setVStyle(t.style); setCam(t.cam); setLight(t.light); setMood(t.mood);
    setScenes([]); setProject(null); setMode("create"); setTab("prompt");
    flash(`Template "${t.name}" applied — edit anything, then generate.`);
  }

  /* ---------------- image to video ---------------- */

  async function uploadImage(file: File) {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return setError("Upload a PNG, JPG or WEBP image.");
    if (file.size > 15 * 1024 * 1024) return setError("The image is too large (max 15 MB).");
    setUploading(true); setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file); fd.append("kind", "image"); fd.append("name", file.name.slice(0, 80)); fd.append("source", "owned");
      const res = await fetch("/api/assets", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Upload failed.");
      setAssets((a) => [d.asset, ...a]);
      setStartAsset(d.asset.id);
      setMode("image");
      flash("Image uploaded — it will be the first frame of your video.");
    } catch (e) { setError((e as Error).message); }
    setUploading(false);
  }

  async function runImageToVideo() {
    if (!startAsset) return setError("Pick or upload an image first.");
    if (imgPrompt.trim().length < 3) return setError("Describe how the image should move.");
    setBusy("image"); setError(null); setResultVideo(""); setElapsed(0);
    try {
      const r = await postAndWait<{ generation: { outputs: string[] }; credits: number }>("/api/generate/video", {
        prompt: imgPrompt.trim(), duration: imgDur, quality, aspectRatio: aspect, nativeAudio: imgAudio, startAssetId: startAsset,
      }, { onTick: setElapsed });
      setResultVideo(r.generation?.outputs?.[0] || "");
      if (typeof r.credits === "number") dispatch(setCredits(r.credits));
      flash("Your video is ready — it's also saved in My Creations.");
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }

  /* ---------------- generate / draft / batch ---------------- */

  async function generate() {
    if (mode === "image") return runImageToVideo();
    if (mode === "batch") return runBatch();
    if (mode === "template") return setMode("create");
    if (mode === "script") {
      if (scriptText.trim().length < 10) return setError("Paste or write your script first.");
      setBusy("generate"); setError(null);
      const p = await createProject({ script: scriptText });
      setBusy(null);
      if (p) router.push(`/dashboard/projects/${p.id}`);
      return;
    }
    if (prompt.trim().length < 10) return setError("Write a longer prompt first.");
    setBusy("generate"); setError(null);
    const p = project || (await createProject());
    setBusy(null);
    if (p) router.push(`/dashboard/projects/${p.id}`);
  }

  async function saveDraft() {
    if (mode === "script" ? scriptText.trim().length < 10 : prompt.trim().length < 10) return setError("Write a longer prompt or script first.");
    setBusy("draft"); setError(null);
    const p = await createProject(mode === "script" ? { script: scriptText } : {});
    setBusy(null);
    if (p) { setProject(p); setScenes(p.scenes || []); loadRecent(); flash(`Draft saved: "${p.title}". Open it from My Projects any time.`); }
  }

  async function openEditor() {
    if (project) return router.push(`/dashboard/projects/${project.id}`);
    if (prompt.trim().length < 10 && scriptText.trim().length < 10) return setError("Write a prompt or create a storyboard first.");
    setBusy("edit"); setError(null);
    const p = await createProject(mode === "script" ? { script: scriptText } : {});
    setBusy(null);
    if (p) router.push(`/dashboard/projects/${p.id}`);
  }

  async function runBatch() {
    const lines = batchText.split("\n").map((l) => l.trim()).filter((l) => l.length >= 10).slice(0, 10);
    if (!lines.length) return setError("Add at least one prompt (one per line, 10+ characters each).");
    setBusy("batch"); setError(null);
    const out: { prompt: string; id?: string; error?: string; rendering?: boolean }[] = lines.map((l) => ({ prompt: l }));
    setBatchOut([...out]);
    for (let i = 0; i < lines.length; i++) {
      const p = await createProject({ brief: lines[i] });
      if (!p) { out[i] = { prompt: lines[i], error: "Could not create" }; setBatchOut([...out]); continue; }
      out[i] = { prompt: lines[i], id: p.id };
      if (batchRender) {
        const r = await fetch(`/api/projects/${p.id}/render`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
        const d = await r.json().catch(() => ({}));
        out[i] = r.ok ? { ...out[i], rendering: true } : { ...out[i], error: d.error || "Render could not start" };
      }
      setBatchOut([...out]);
    }
    setError(null);
    setBusy(null);
    loadRecent();
  }

  function fullscreen() {
    const el = previewRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => setError("Fullscreen isn't available in this browser."));
  }

  let acc = 0;
  const timed = scenes.map((s) => { const start = acc; acc += s.duration; return { ...s, start, end: acc }; });
  const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, "0")}`;
  const selected = assets.find((a) => a.id === startAsset);
  const previewSrc = resultVideo || project?.final?.url || "";

  const cta = useMemo(() => {
    if (mode === "image") return busy === "image" ? `Generating… ${elapsed}s` : "Generate Video";
    if (mode === "batch") return busy === "batch" ? "Creating projects…" : `Create ${batchCount || ""} ${batchRender ? "& Render" : "Drafts"}`.replace("  ", " ");
    if (mode === "script") return "Create Video from Script";
    if (mode === "template") return "Use the selected template";
    return "Generate Video";
  }, [mode, busy, elapsed, batchCount, batchRender]);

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
          {ACTIONS.map((a) => (
            <button key={a.k} type="button" onClick={() => { setMode(a.k); setError(null); }} className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors",
              mode === a.k ? "bg-gradient-to-r from-brand-light to-indigo text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.9)]" : "border border-line bg-surface text-ink-soft hover:border-brand/40"
            )}><a.Icon className="h-4 w-4" /> {a.label}</button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)_minmax(0,1.1fr)]">
        {/* ===== Create panel ===== */}
        <div className="card space-y-5 p-5">
          {mode === "create" && (
            <>
              <div className="flex gap-2">
                <TabBtn active={tab === "prompt"} onClick={() => setTab("prompt")}>1. Create with AI Prompt</TabBtn>
                <TabBtn active={tab === "guided"} onClick={() => setTab("guided")}>Guided Workflow</TabBtn>
              </div>
              {tab === "prompt" ? (
                <div>
                  <textarea
                    rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value.slice(0, 1000))}
                    className="w-full resize-none rounded-xl border border-line bg-base/60 p-3.5 text-sm leading-relaxed text-ink placeholder:text-faint outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
                    placeholder="Describe the video you want to create…"
                  />
                  <div className="mt-1 flex items-center justify-between text-[11px] text-faint">
                    {undoPrompt ? <button type="button" onClick={() => { setPrompt(undoPrompt); setUndoPrompt(null); }} className="inline-flex items-center gap-1 text-brand-light hover:underline"><Undo2 className="h-3 w-3" /> Undo improve</button> : <span />}
                    <span>{prompt.length} / 1,000</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <MiniBtn Icon={Sparkles} onClick={improvePrompt}>Improve Prompt</MiniBtn>
                    <MiniBtn Icon={ScrollText} onClick={scriptWithAI} loading={busy === "script"}>Script with AI</MiniBtn>
                    <MiniBtn Icon={Clapperboard} onClick={genStoryboard} loading={busy === "story"}>Storyboard</MiniBtn>
                    <MiniBtn Icon={Shuffle} onClick={adVariations}>Ad Variations</MiniBtn>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-muted">Answer a few questions and we&apos;ll write the prompt for you.</p>
                  <GField label="What is the video about?" value={g.subject} onChange={(v) => setG({ ...g, subject: v })} placeholder="e.g. our new vitamin C face serum" />
                  <GField label="Who is it for?" value={g.audience} onChange={(v) => setG({ ...g, audience: v })} placeholder="e.g. women 25–40 who care about skincare" />
                  <GField label="Key benefits / message" value={g.benefits} onChange={(v) => setG({ ...g, benefits: v })} placeholder="e.g. brighter skin in 7 days, dermatologist tested" />
                  <GField label="Call to action" value={g.cta} onChange={(v) => setG({ ...g, cta: v })} placeholder="e.g. Order now — 20% off" />
                  <label className="block text-xs"><span className="mb-1 block text-muted">Where will it be posted?</span>
                    <select value={g.platform} onChange={(e) => setG({ ...g, platform: e.target.value })} className="sel">{PLATFORMS.map((p) => <option key={p.label}>{p.label}</option>)}</select>
                  </label>
                  <button type="button" onClick={buildGuided} className="inline-flex items-center gap-2 rounded-lg bg-brand/20 px-3 py-2 text-xs font-semibold text-brand-light hover:bg-brand/30"><Wand2 className="h-3.5 w-3.5" /> Build my prompt</button>
                </div>
              )}
            </>
          )}

          {mode === "script" && (
            <div>
              <p className="mb-1 text-sm font-semibold text-ink-soft">Script to Video</p>
              <p className="mb-2 text-xs text-muted">Paste your script. Each paragraph becomes one scene, narrated with an AI voice and matching visuals.</p>
              <textarea rows={9} value={scriptText} onChange={(e) => setScriptText(e.target.value.slice(0, 20000))}
                placeholder={"Scene 1 narration…\n\nScene 2 narration…\n\nScene 3 narration…"}
                className="w-full resize-y rounded-xl border border-line bg-base/60 p-3.5 text-sm leading-relaxed text-ink placeholder:text-faint outline-none focus:border-brand/50" />
              <div className="mt-1 flex justify-between text-[11px] text-faint"><span>{scriptWords} words · ≈ {clock(Math.round(scriptWords / 2.5))} of narration</span><span>{scriptText.length} / 20,000</span></div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-muted">Scene length
                  <select value={sceneSecs} onChange={(e) => setSceneSecs(Number(e.target.value))} className="sel w-24">{[4, 5, 6, 8, 10].map((s) => <option key={s} value={s}>{s}s</option>)}</select>
                </label>
                <MiniBtn Icon={Clapperboard} onClick={genStoryboard} loading={busy === "story"}>Preview storyboard</MiniBtn>
                <MiniBtn Icon={ScrollText} onClick={scriptWithAI} loading={busy === "script"}>Write from my prompt</MiniBtn>
              </div>
            </div>
          )}

          {mode === "image" && (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-ink-soft">Image to Video</p>
                <p className="text-xs text-muted">Your image becomes the first frame; the AI animates it.</p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-faint hover:border-brand/40 hover:text-brand-light">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}<span className="text-[10px]">Upload</span>
                </button>
                {assets.slice(0, 11).map((a) => (
                  <button key={a.id} type="button" onClick={() => setStartAsset(a.id)} title={a.name}
                    className={cn("relative aspect-square overflow-hidden rounded-xl border-2", startAsset === a.id ? "border-brand" : "border-transparent hover:border-line")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                    {startAsset === a.id && <span className="absolute right-1 top-1 rounded-full bg-brand p-0.5 text-white"><Check className="h-3 w-3" /></span>}
                  </button>
                ))}
              </div>
              <textarea rows={3} value={imgPrompt} onChange={(e) => setImgPrompt(e.target.value.slice(0, 1000))} placeholder="How should it move? e.g. camera slowly orbits the bottle, petals fall around it"
                className="w-full resize-none rounded-xl border border-line bg-base/60 p-3 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50" />
              <div>
                <p className="mb-1.5 text-xs text-muted">Duration · {imgDur}s</p>
                <div className="flex flex-wrap gap-1.5">{VIDEO_DURATIONS.map((d) => <Chip key={d} on={imgDur === d} onClick={() => setImgDur(d)}>{d}s</Chip>)}</div>
              </div>
              <label className="flex items-center gap-2 text-xs text-ink-soft"><input type="checkbox" checked={imgAudio} onChange={(e) => setImgAudio(e.target.checked)} /> AI sound effects & ambience</label>
            </div>
          )}

          {mode === "template" && (
            <div>
              <p className="mb-1 text-sm font-semibold text-ink-soft">Templates</p>
              <p className="mb-3 text-xs text-muted">Pick a ready-made starting point. It fills the prompt, format and style — you can change everything.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {TEMPLATES.map((t) => (
                  <button key={t.name} type="button" onClick={() => applyTemplate(t)} className="rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-brand/50 hover:bg-brand/10">
                    <p className="text-[13px] font-semibold text-ink">{t.name}</p>
                    <p className="text-[10px] text-brand-light">{t.hint}</p>
                    <p className="mt-1 line-clamp-2 text-[11px] text-muted">{t.prompt}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "batch" && (
            <div>
              <p className="mb-1 text-sm font-semibold text-ink-soft">Batch Generate</p>
              <p className="mb-2 text-xs text-muted">One video idea per line (up to 10). Each becomes its own project with the settings below.</p>
              <textarea rows={7} value={batchText} onChange={(e) => setBatchText(e.target.value.slice(0, 6000))}
                placeholder={"Summer sale ad for our cotton kurtas, bright and festive\nUnboxing video for wireless earbuds, clean studio look\nCafe promo: fresh coffee, cosy seating, weekend offer"}
                className="w-full resize-y rounded-xl border border-line bg-base/60 p-3 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50" />
              <label className="mt-2 flex items-center gap-2 text-xs text-ink-soft"><input type="checkbox" checked={batchRender} onChange={(e) => setBatchRender(e.target.checked)} /> Start rendering immediately (uses credits)</label>
              {batchOut.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {batchOut.map((b, i) => (
                    <li key={i} className="flex items-center gap-2 rounded-lg border border-line bg-surface/50 px-2.5 py-1.5 text-[11px]">
                      {b.error ? <AlertCircle className="h-3.5 w-3.5 shrink-0 text-danger" /> : b.id ? <Check className="h-3.5 w-3.5 shrink-0 text-success" /> : <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-light" />}
                      <span className="min-w-0 flex-1 truncate text-ink-soft">{b.prompt}</span>
                      {b.error && <span className="text-danger">{b.error}</span>}
                      {b.rendering && <span className="text-brand-light">rendering</span>}
                      {b.id && <Link href={`/dashboard/projects/${b.id}`} className="inline-flex items-center gap-0.5 text-brand-light hover:underline">Open <ExternalLink className="h-3 w-3" /></Link>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Model / quality */}
          {mode !== "template" && (
            <div>
              <p className="mb-2 text-sm font-semibold text-ink-soft">2. Choose Quality <span className="text-faint">(render tier)</span></p>
              <div className="grid grid-cols-3 gap-2.5">
                {MODELS.map((m) => (
                  <button key={m.k} type="button" onClick={() => setQuality(m.k)} className={cn(
                    "relative flex flex-col items-center gap-1 rounded-xl border p-3 text-center transition-all",
                    quality === m.k ? "border-brand/60 bg-brand/15 ring-1 ring-brand/40" : "border-line bg-surface hover:border-brand/30"
                  )}>
                    <span className="absolute left-2 top-2 rounded bg-brand/30 px-1 text-[9px] font-bold text-brand-light">{m.badge}</span>
                    <span className="mt-2 text-[13px] font-semibold text-ink">{m.name}</span>
                    <span className="text-[10px] text-muted">{m.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Settings + Style */}
          {mode !== "template" && (
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-ink-soft">3. Video Settings</p>
                {(mode === "create" || mode === "batch") && (
                  <Field label="Duration"><select value={lenIdx} onChange={(e) => { setLenIdx(Number(e.target.value)); setScenes([]); setProject(null); }} className="sel">{LENGTHS.map((l, i) => <option key={l.label} value={i}>{l.label}</option>)}</select></Field>
                )}
                <Field label="Aspect Ratio"><select value={aspect} onChange={(e) => setAspect(e.target.value)} className="sel">{ASPECTS.map((a) => <option key={a.v} value={a.v}>{a.label}</option>)}</select></Field>
                <Field label="Resolution"><select value={quality} onChange={(e) => setQuality(e.target.value as Quality)} className="sel">{MODELS.map((m) => <option key={m.k} value={m.k}>{m.k} ({m.name})</option>)}</select></Field>
                {mode !== "image" && <Field label="Frame Rate"><select value={fps} onChange={(e) => setFps(Number(e.target.value))} className="sel">{FPS.map((f) => <option key={f} value={f}>{f} FPS</option>)}</select></Field>}
              </div>
              {mode !== "image" && (
                <div className="space-y-2.5">
                  <p className="text-sm font-semibold text-ink-soft">4. Style & Scene</p>
                  <Field label="Video Style"><select value={vStyle} onChange={(e) => setVStyle(e.target.value)} className="sel">{V_STYLE.map((v) => <option key={v}>{v}</option>)}</select></Field>
                  <Field label="Camera Style"><select value={cam} onChange={(e) => setCam(e.target.value)} className="sel">{CAM.map((c) => <option key={c}>{c}</option>)}</select></Field>
                  <Field label="Lighting"><select value={light} onChange={(e) => setLight(e.target.value)} className="sel">{LIGHT.map((l) => <option key={l}>{l}</option>)}</select></Field>
                  <Field label="Mood"><select value={mood} onChange={(e) => setMood(e.target.value)} className="sel">{MOOD.map((m) => <option key={m}>{m}</option>)}</select></Field>
                </div>
              )}
            </div>
          )}

          {/* Assets */}
          {mode !== "template" && mode !== "image" && (
            <div>
              <p className="mb-2 text-sm font-semibold text-ink-soft">5. Add Assets <span className="text-faint">(animate one with Image to Video)</span></p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-faint hover:border-brand/40 hover:text-brand-light">
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}<span className="text-[10px]">Upload</span>
                </button>
                {assets.slice(0, 4).map((a) => (
                  <button key={a.id} type="button" title={`Animate “${a.name}”`} onClick={() => { setStartAsset(a.id); setMode("image"); }} className="h-16 w-16 shrink-0 overflow-hidden rounded-xl ring-1 ring-line hover:ring-brand/60">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                  </button>
                ))}
                {Array.from({ length: Math.max(0, 4 - assets.length) }).map((_, i) => (
                  <button key={`e${i}`} type="button" onClick={() => fileRef.current?.click()} title="Upload an image" className="h-16 w-16 shrink-0 rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line hover:ring-brand/40" />
                ))}
                <Link href="/dashboard/assets" title="Open Asset Library" className="flex h-16 w-10 items-center justify-center rounded-xl border border-line text-faint hover:border-brand/40 hover:text-brand-light">···</Link>
              </div>
            </div>
          )}

          {mode !== "template" && mode !== "image" && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Toggle on={music} onClick={() => setMusic((v) => !v)} icon={<Music2 className="h-3.5 w-3.5" />}>Music bed</Toggle>
              <Toggle on={voice || mode === "script"} onClick={() => mode !== "script" && setVoice((v) => !v)} icon={<Mic className="h-3.5 w-3.5" />}>AI voiceover</Toggle>
              <Toggle on={captions} onClick={() => setCaptions((v) => !v)} icon={<Captions className="h-3.5 w-3.5" />}>Captions</Toggle>
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadImage(f); e.target.value = ""; }} />
        </div>

        {/* ===== Storyboard ===== */}
        <div className="card flex flex-col p-5">
          <p className="mb-3 text-sm font-semibold text-ink-soft">6. Storyboard <span className="text-faint">(Auto-generated)</span></p>
          {mode === "image" ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line p-4 text-center">
              {selected ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={selected.url} alt={selected.name} className="max-h-64 rounded-lg object-contain" />
                  <p className="text-xs text-muted">Start frame: <b className="text-ink-soft">{selected.name || "image"}</b></p>
                </>
              ) : (
                <>
                  <ImageIcon className="h-7 w-7 text-faint" />
                  <p className="max-w-[220px] text-xs text-muted">Upload or pick an image on the left. It becomes the first frame of your video.</p>
                  <button type="button" onClick={() => fileRef.current?.click()} className="rounded-lg bg-brand/20 px-3 py-1.5 text-xs font-semibold text-brand-light hover:bg-brand/30">Upload image</button>
                </>
              )}
            </div>
          ) : busy === "story" ? (
            <div className="flex flex-1 items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>
          ) : timed.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line py-12 text-center">
              <Clapperboard className="h-7 w-7 text-faint" />
              <p className="max-w-[200px] text-xs text-muted">Write a prompt, then hit <b className="text-ink-soft">Storyboard</b> to auto-plan your scenes.</p>
              <button type="button" onClick={genStoryboard} className="rounded-lg bg-brand/20 px-3 py-1.5 text-xs font-semibold text-brand-light hover:bg-brand/30">Generate storyboard</button>
            </div>
          ) : (
            <div className="space-y-2 overflow-y-auto pr-1" style={{ maxHeight: 520 }}>
              <p className="text-[11px] text-faint">{timed.length} scenes · {clock(acc)} · edit every scene after you generate</p>
              {timed.map((s, i) => (
                <div key={i} className="flex items-center gap-2.5 rounded-xl border border-line bg-surface/50 p-2">
                  <GripVertical className="h-4 w-4 shrink-0 text-faint" />
                  <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-base">
                    {s.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.image} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center"><Film className="h-4 w-4 text-faint" /></div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold text-ink">Scene {i + 1} <span className="font-normal text-faint">({s.start}–{s.end}s)</span></p>
                    <p className="truncate text-[11px] text-muted" title={s.narration}>{s.narration}</p>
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
              <p className="text-sm font-semibold text-ink-soft">Preview <span className="text-faint">({quality})</span></p>
              <button type="button" onClick={fullscreen} title="Fullscreen" className="rounded-md p-1 text-faint hover:bg-white/5 hover:text-ink"><Maximize2 className="h-4 w-4" /></button>
            </div>
            <div ref={previewRef} className="relative aspect-video overflow-hidden rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line">
              {previewSrc ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video src={previewSrc} controls autoPlay className="h-full w-full bg-black object-contain" />
              ) : busy === "image" ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-faint">
                  <Loader2 className="h-6 w-6 animate-spin text-brand-light" />
                  <span className="text-xs">Rendering your video… {elapsed}s (usually 1–4 min)</span>
                </div>
              ) : mode === "image" && selected ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selected.url} alt="" className="h-full w-full object-contain" />
              ) : scenes[0]?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={scenes[0].image} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-faint">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/40"><Play className="h-5 w-5 fill-current" /></span>
                  <span className="text-xs">Your rendered preview appears here</span>
                </div>
              )}
              {!previewSrc && <span className="absolute bottom-2 left-3 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">0:00 / {clock(seconds)}</span>}
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-soft" title="Live estimate from the same price list used to bill you. You only pay for what is actually generated; failed scenes are refunded.">
                Estimated Cost & Credits <Info className="h-3.5 w-3.5 text-faint" />
              </p>
              <p className="font-display text-xl font-bold text-brand-light">≈ {cost ? totalCr.toLocaleString() : "…"}</p>
            </div>
            <p className="mt-0.5 text-[11px] text-muted">
              {mode === "batch" ? `${Math.max(1, batchCount)} × ${perVideo} credits · ` : ""}{quality}, {clock(seconds)}{cost?.demo ? " · demo mode" : ""}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <CostTile Icon={Film} label="Video" v={cost?.video ?? 0} />
              <CostTile Icon={Mic} label="Voiceover" v={cost?.voice ?? 0} off={mode === "image" || !(voice || mode === "script")} />
              <CostTile Icon={Music2} label="Music" v={cost?.music ?? 0} off={mode === "image" || !music} />
            </div>
            <p className="mt-3 flex items-center justify-between border-t border-line pt-2 text-[11px] text-muted">
              <span>Time estimate</span>
              <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> ≈ {mode === "image" ? "1–4 min" : seconds <= 60 ? "3–8 min" : `${Math.ceil(seconds / 8 / 12)}–${Math.ceil(seconds / 8 / 6)} min`}</span>
            </p>
          </div>

          <div className="space-y-2">
            <button type="button" onClick={generate} disabled={!!busy} className="btn-sheen flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light via-brand to-indigo text-sm font-bold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)] disabled:opacity-60">
              {busy === "generate" || busy === "image" || busy === "batch" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Clapperboard className="h-5 w-5" />}
              <span>{cta} {mode !== "template" && cost && <span className="font-normal opacity-90">≈ {totalCr.toLocaleString()} Credits</span>}</span>
            </button>
            {mode !== "image" && mode !== "batch" && mode !== "template" && (
              <button type="button" onClick={saveDraft} disabled={!!busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-medium text-ink-soft hover:border-brand/40 disabled:opacity-60">
                {busy === "draft" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Save as Draft
              </button>
            )}
            <button type="button" onClick={() => { loadRecent(); queueRef.current?.scrollIntoView({ behavior: "smooth" }); }} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-medium text-ink-soft hover:border-brand/40">
              <Layers className="h-4 w-4" /> Render Queue ({recent.filter((p) => p.status === "rendering" || p.status === "assembling").length} running · {recent.length} projects)
            </button>
          </div>

          {notice && <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success"><Check className="h-4 w-4" /> {notice}</p>}
          {error && <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
        </div>
      </div>

      {/* ===== Timeline ===== */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex gap-2">
            <span className="rounded-xl bg-gradient-to-r from-brand-light to-indigo px-3.5 py-2 text-xs font-semibold text-white">Timeline</span>
            <TabBtn active={false} onClick={openEditor}>{busy === "edit" ? "Opening…" : "Edit in full editor"}</TabBtn>
          </div>
          <div className="flex items-center gap-2 text-faint">
            <Play className="h-4 w-4" /><span className="text-xs">0:00 / {clock(seconds)}</span>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-[11px] text-muted">Video (Scenes)</span>
            <div className="flex h-9 flex-1 items-center gap-1 overflow-hidden rounded-lg bg-base/60 p-1">
              {(timed.length ? timed : Array.from({ length: Math.min(8, len.scenes) }, () => null)).slice(0, 12).map((s, i) => (
                <button key={i} type="button" onClick={openEditor} title={s ? `Scene ${i + 1}: ${s.narration}` : "Generate a storyboard first"}
                  className="flex h-full flex-1 items-center justify-center truncate rounded bg-gradient-to-r from-brand/40 to-indigo/30 px-1 text-[9px] text-white/80 ring-1 ring-white/5 hover:ring-brand/60">
                  {s ? `S${i + 1}` : ""}
                </button>
              ))}
            </div>
          </div>
          <Track label="Voiceover" on={voice || mode === "script"} color="from-fuchsia/40 to-pink/30" onToggle={() => mode !== "script" && setVoice((v) => !v)} />
          <Track label="Music (BGM)" on={music} color="from-teal/40 to-cyan/30" onToggle={() => setMusic((v) => !v)} />
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setCaptions((v) => !v)} className="w-28 shrink-0 text-left text-[11px] text-muted hover:text-ink-soft">Text / Captions {captions ? "" : "(off)"}</button>
            <div className={cn("flex h-9 flex-1 items-center gap-1 overflow-hidden rounded-lg bg-base/60 p-1", !captions && "opacity-40")}>
              {(timed.length ? timed.slice(0, 6).map((s) => s.narration.split(" ").slice(0, 3).join(" ")) : ["Captions", "follow", "the", "narration"]).map((c, i) => (
                <span key={i} className="flex h-full flex-1 items-center justify-center truncate rounded bg-surface px-2 text-[9px] text-muted ring-1 ring-line">{c}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Render queue / my projects */}
      <div ref={queueRef} id="my-projects" className="card scroll-mt-20 p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-ink-soft">My Projects &amp; Render Queue</p>
          <button type="button" onClick={loadRecent} className="text-[11px] text-brand-light hover:underline">Refresh</button>
        </div>
        {recent.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted">No projects yet — generate or save a draft to see it here.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((p) => (
              <Link key={p.id} href={`/dashboard/projects/${p.id}`} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-soft hover:border-brand/40">
                <Film className="h-3.5 w-3.5 shrink-0 text-faint" />
                <span className="min-w-0 flex-1 truncate">{p.title}</span>
                <StatusBadge status={p.status} done={p.done} total={p.scenes} />
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" />
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Ad variations modal */}
      {variants && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setVariants(null)} />
          <div className="relative w-full max-w-lg rounded-2xl border border-line bg-elevated p-5 shadow-2xl">
            <button type="button" onClick={() => setVariants(null)} className="absolute right-4 top-4 text-faint hover:text-ink"><X className="h-4 w-4" /></button>
            <h3 className="font-display text-lg font-semibold text-ink">Ad Variations</h3>
            <p className="mb-3 text-xs text-muted">Four creative angles on your idea. Pick one to use it.</p>
            <div className="space-y-2">
              {variants.map((v) => (
                <button key={v.name} type="button" onClick={() => {
                  setUndoPrompt(prompt); setPrompt(v.prompt); setVStyle(v.style); if (v.aspect) setAspect(v.aspect);
                  setScenes([]); setProject(null); setVariants(null); flash(`"${v.name}" variation applied.`);
                }} className="w-full rounded-xl border border-line bg-surface p-3 text-left hover:border-brand/50 hover:bg-brand/10">
                  <p className="text-[13px] font-semibold text-ink">{v.name} <span className="font-normal text-faint">· {v.style}{v.aspect ? ` · ${v.aspect}` : ""}</span></p>
                  <p className="mt-0.5 text-[11px] text-muted">{v.prompt}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status, done, total }: { status: string; done: number; total: number }) {
  const map: Record<string, string> = { ready: "bg-success/15 text-success", rendering: "bg-brand/20 text-brand-light", assembling: "bg-brand/20 text-brand-light", failed: "bg-danger/15 text-danger", draft: "bg-white/5 text-muted" };
  const label = status === "rendering" ? `rendering ${done}/${total}` : status;
  return <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium", map[status] || map.draft)}>{label}</span>;
}
function Track({ label, on, color, onToggle }: { label: string; on: boolean; color: string; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={onToggle} className="w-28 shrink-0 text-left text-[11px] text-muted hover:text-ink-soft">{label} {on ? "" : "(off)"}</button>
      <div className={cn("flex h-9 flex-1 items-center gap-1 overflow-hidden rounded-lg bg-base/60 p-1", !on && "opacity-40")}>
        <span className={cn("h-5 w-full rounded bg-gradient-to-r", color)} style={{ maskImage: "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 4px)", WebkitMaskImage: "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 4px)" }} />
      </div>
    </div>
  );
}
function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors", active ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "border border-line bg-surface text-muted hover:text-ink-soft")}>{children}</button>;
}
function MiniBtn({ Icon, children, onClick, loading }: { Icon: typeof Zap; children: React.ReactNode; onClick: () => void; loading?: boolean }) {
  return <button type="button" onClick={onClick} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-brand/40 hover:text-ink-soft disabled:opacity-60">{loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />} {children}</button>;
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("rounded-lg border px-2.5 py-1 text-[11px] font-medium", on ? "border-brand/60 bg-brand/15 text-ink" : "border-line bg-surface text-muted hover:text-ink-soft")}>{children}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex items-center justify-between gap-2 text-xs"><span className="text-muted">{label}</span><span className="w-[58%]">{children}</span></label>;
}
function GField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="block text-xs"><span className="mb-1 block text-muted">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value.slice(0, 200))} placeholder={placeholder}
        className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50" />
    </label>
  );
}
function CostTile({ Icon, label, v, off }: { Icon: typeof Zap; label: string; v: number; off?: boolean }) {
  return <div className={cn("rounded-xl border border-line bg-surface/50 p-2", off && "opacity-40")}><Icon className="mx-auto h-4 w-4 text-brand-light" /><p className="mt-1 text-[11px] font-semibold text-ink">{label}</p><p className="text-[10px] text-muted">{off ? "off" : `${v} credits`}</p></div>;
}
function Toggle({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all", on ? "border-brand/50 bg-brand/15 text-ink" : "border-line text-muted hover:text-ink-soft")}>{icon} {children}</button>;
}
