"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Megaphone, Loader2, AlertCircle, Check, Sparkles, Plus, Rocket, Library, Images,
  BarChart3, FlaskConical, ShoppingCart, Smartphone, MousePointerClick, Heart, Users,
  Play, Video, ImageIcon, Type, Layers, TrendingUp, Filter, Target, CheckCircle2, X,
} from "lucide-react";
import { cn } from "@/lib/cn";

const STEPS = [
  { n: 1, title: "Campaign Setup", sub: "Goal, audience, budget" },
  { n: 2, title: "AI Creative", sub: "Script, video, images" },
  { n: 3, title: "Ad Setup", sub: "Platforms & targeting" },
  { n: 4, title: "Review & Launch", sub: "Approve & publish" },
];
const GOALS = [
  { key: "sales", label: "Product Sales", Icon: ShoppingCart },
  { key: "awareness", label: "Brand Awareness", Icon: Megaphone },
  { key: "leads", label: "Lead Generation", Icon: Users },
  { key: "installs", label: "App Installs", Icon: Smartphone },
  { key: "traffic", label: "Website Traffic", Icon: MousePointerClick },
  { key: "engagement", label: "Engagement", Icon: Heart },
];
const CATEGORIES = ["Skincare & Beauty", "Electronics", "Fashion", "Food & Beverage", "Fitness", "Home & Living", "Other"];
const LOCATIONS = ["India (All)", "United States", "United Kingdom", "Global", "UAE"];
const AGES = [{ l: "13 – 17", min: 13, max: 17 }, { l: "18 – 24", min: 18, max: 24 }, { l: "18 – 34", min: 18, max: 34 }, { l: "18 – 45", min: 18, max: 45 }, { l: "25 – 45", min: 25, max: 45 }, { l: "45+", min: 45, max: 65 }];
const GENDERS = [{ l: "All", v: "all" }, { l: "Male", v: "male" }, { l: "Female", v: "female" }];
const DURATIONS = [{ l: "7 Days", d: 7 }, { l: "15 Days", d: 15 }, { l: "30 Days", d: 30 }, { l: "60 Days", d: 60 }];
const PLATFORMS = [
  { k: "YouTube", label: "YouTube Ads (In-stream, Shorts)" },
  { k: "Instagram", label: "Instagram Ads (Reels, Feed, Stories)" },
  { k: "Facebook", label: "Facebook Ads (Feed, Reels)" },
  { k: "Google", label: "Google Ads (Search, Display, YouTube)" },
  { k: "LinkedIn", label: "LinkedIn Ads (B2B, Lead Gen)" },
  { k: "TikTok", label: "TikTok Ads (Short Video)" },
];
const FORMATS = ["Video (MP4)", "Image", "Carousel"];
const RATIOS = ["9:16 (Reels/Shorts)", "16:9 (YouTube)", "1:1 (Feed)", "4:5 (Portrait)"];
const QUALITIES = ["1080p (Full HD)", "4K (High)"];
const CTAS = ["Buy Now", "Learn More", "Sign Up", "Shop Now", "Download"];

interface Creative { hooks: string[]; scripts: string[]; ctas: string[]; adCopy: string[] }
interface Campaign { id: string; name: string; status: string; creative: Creative; launch?: { authorized?: boolean; authorizedBy?: string } }

export default function AdsPage() {
  const [goal, setGoal] = useState("sales");
  const [product, setProduct] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [location, setLocation] = useState(LOCATIONS[0]);
  const [ageIdx, setAgeIdx] = useState(3);
  const [gender, setGender] = useState("all");
  const [interests, setInterests] = useState<string[]>(["Skincare", "Beauty", "Self Care"]);
  const [interestInput, setInterestInput] = useState("");
  const [daily, setDaily] = useState("1000");
  const [durIdx, setDurIdx] = useState(2);
  const [creativeTab, setCreativeTab] = useState("video");
  const [prompt, setPrompt] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(["YouTube", "Instagram", "Facebook", "Google"]);
  const [adFormat, setAdFormat] = useState(FORMATS[0]);
  const [ratio, setRatio] = useState(RATIOS[0]);
  const [quality, setQuality] = useState(QUALITIES[1]);
  const [cta, setCta] = useState(CTAS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [authName, setAuthName] = useState("");
  const [authing, setAuthing] = useState(false);
  const [showAdv, setShowAdv] = useState(false);
  const [adv, setAdv] = useState({ startDate: new Date().toISOString().slice(0, 10), bidStrategy: "Lowest cost (auto)", frequencyCap: "3 per week", placements: "Automatic", utm: "" });
  const [modal, setModal] = useState<"none" | "library" | "ab">("none");
  const [library, setLibrary] = useState<(Campaign & { product?: string; createdAt?: string })[] | null>(null);
  async function openLibrary() {
    setModal("library"); setLibrary(null);
    const r = await fetch("/api/campaign").catch(() => null);
    setLibrary(r?.ok ? (await r.json()).items || [] : []);
  }

  const age = AGES[ageIdx];
  const days = DURATIONS[durIdx].d;
  const total = (Number(daily) || 0) * days;
  const canGo = !busy && product.trim().length >= 2;
  const launched = campaign?.launch?.authorized;

  // Honest planning estimates derived from the real budget (labelled Estimated).
  const reach = Math.round(total / 40 * 1000); // ~₹40 CPM
  const clicks = Math.round(reach * 0.015);
  const conversions = Math.round(clicks * 0.03);
  const fmtK = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M+` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K+` : String(n));

  async function generate() {
    if (!canGo) return setError("Enter a product name first.");
    setBusy(true); setError(null); setCampaign(null);
    try {
      const r = await fetch("/api/campaign", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: product, goal, product, category,
          audience: { location, ageMin: age.min, ageMax: age.max, gender, interests },
          budget: { daily: Number(daily) || 0, total, days },
          platforms,
          setup: { adFormat, ratio, quality, cta, ...adv },
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not build the campaign");
      setCampaign(d.campaign);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setBusy(false); }
  }

  async function authorize() {
    if (!campaign || authName.trim().length < 2) return setError("Enter the authorizer's name to launch.");
    setAuthing(true); setError(null);
    const r = await fetch(`/api/campaign/${campaign.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "authorize-launch", authorizedBy: authName }),
    });
    if (r.ok) setCampaign((await r.json()).campaign);
    setAuthing(false);
  }

  function addInterest() {
    const v = interestInput.trim();
    if (v && !interests.includes(v)) setInterests([...interests, v]);
    setInterestInput("");
  }

  const activeStep = launched ? 4 : campaign ? 3 : 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-light to-indigo text-white"><Megaphone className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">Ad Campaign Studio – Create, Plan &amp; Launch AI Ads</h1>
            <p className="text-sm text-muted">Turn your product, brand and ideas into high-performing ad campaigns with AI.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={generate} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo px-3.5 py-2 text-xs font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.9)] disabled:opacity-60"><Plus className="h-4 w-4" /> Create Campaign</button>
          <HeaderBtn Icon={Library} onClick={openLibrary}>Campaign Library</HeaderBtn>
          <HeaderBtn Icon={Images} href="/dashboard/assets">Ad Assets</HeaderBtn>
          <HeaderBtn Icon={BarChart3} href="/dashboard/insights">Performance</HeaderBtn>
          <HeaderBtn Icon={FlaskConical} onClick={() => setModal("ab")}>A/B Test</HeaderBtn>
        </div>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {STEPS.map((s) => (
          <div key={s.n} className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2.5", s.n === activeStep ? "border-brand/60 bg-brand/15" : "border-line bg-surface")}>
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold", s.n < activeStep ? "bg-teal/20 text-teal" : s.n === activeStep ? "bg-gradient-to-br from-brand-light to-indigo text-white" : "bg-white/5 text-faint")}>{s.n < activeStep ? <Check className="h-3.5 w-3.5" /> : s.n}</span>
            <span className="min-w-0"><span className="block truncate text-[12px] font-semibold text-ink">{s.title}</span><span className="block truncate text-[10px] text-muted">{s.sub}</span></span>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
        {/* ===== Left ===== */}
        <div className="space-y-4">
          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">1. Campaign Goal</p>
            <div className="grid grid-cols-3 gap-2">
              {GOALS.map((g) => (
                <button key={g.key} onClick={() => setGoal(g.key)} className={cn("relative flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition-all",
                  goal === g.key ? "border-brand/60 bg-brand/15 ring-1 ring-brand/40" : "border-line bg-surface hover:border-brand/30")}>
                  {goal === g.key && <CheckCircle2 className="absolute right-1 top-1 h-3 w-3 text-brand-light" />}
                  <g.Icon className="h-4 w-4 text-brand-light" />
                  <span className="text-[10px] font-semibold text-ink">{g.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">2. Product / Brand</p>
            <div className="flex gap-3">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand/20 to-indigo/10 ring-1 ring-line"><Sparkles className="h-6 w-6 text-brand-light" /></span>
              <div className="flex-1 space-y-2">
                <input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Product name (e.g. GlowDerm Face Cream)" className="sel" />
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="sel">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
              </div>
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">3. Target Audience</p>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Location"><select value={location} onChange={(e) => setLocation(e.target.value)} className="sel">{LOCATIONS.map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field label="Age"><select value={ageIdx} onChange={(e) => setAgeIdx(Number(e.target.value))} className="sel">{AGES.map((a, i) => <option key={a.l} value={i}>{a.l}</option>)}</select></Field>
              <Field label="Gender"><select value={gender} onChange={(e) => setGender(e.target.value)} className="sel">{GENDERS.map((g) => <option key={g.v} value={g.v}>{g.l}</option>)}</select></Field>
            </div>
            <p className="mb-1 mt-3 text-[11px] text-muted">Interests</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {interests.map((it) => (
                <span key={it} className="inline-flex items-center gap-1 rounded-lg bg-brand/15 px-2 py-1 text-[11px] text-brand-light">{it}<button onClick={() => setInterests(interests.filter((x) => x !== it))}><X className="h-3 w-3" /></button></span>
              ))}
              <input value={interestInput} onChange={(e) => setInterestInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addInterest())} placeholder="Add…" className="w-20 rounded-lg border border-line bg-base/60 px-2 py-1 text-[11px] text-ink outline-none focus:border-brand/50" />
              <button onClick={addInterest} className="flex h-6 w-6 items-center justify-center rounded-lg border border-line text-faint hover:border-brand/40"><Plus className="h-3 w-3" /></button>
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">4. Budget &amp; Schedule</p>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Daily Budget"><div className="flex items-center rounded-lg border border-line bg-surface/70 px-2"><span className="text-xs text-faint">₹</span><input value={daily} onChange={(e) => setDaily(e.target.value)} type="number" className="w-full bg-transparent py-1.5 text-xs text-ink-soft outline-none" /></div></Field>
              <Field label="Total Budget"><div className="flex items-center rounded-lg border border-line bg-surface/40 px-2 py-1.5 text-xs text-muted">₹{total.toLocaleString()}</div></Field>
              <Field label="Duration"><select value={durIdx} onChange={(e) => setDurIdx(Number(e.target.value))} className="sel">{DURATIONS.map((d, i) => <option key={d.l} value={i}>{d.l}</option>)}</select></Field>
            </div>
          </div>
        </div>

        {/* ===== Center ===== */}
        <div className="space-y-4">
          <div className="card p-4">
            <p className="mb-2.5 text-sm font-semibold text-ink-soft">5. AI Creative Generation</p>
            <div className="mb-2 flex gap-2">
              <CTab active={creativeTab === "video"} onClick={() => setCreativeTab("video")} Icon={Video}>Video Ad</CTab>
              <CTab active={creativeTab === "image"} onClick={() => setCreativeTab("image")} Icon={ImageIcon}>Image Ad</CTab>
              <CTab active={creativeTab === "copy"} onClick={() => setCreativeTab("copy")} Icon={Type}>Ad Copy</CTab>
              <CTab active={creativeTab === "variants"} onClick={() => setCreativeTab("variants")} Icon={Layers}>Variants</CTab>
            </div>
            <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value.slice(0, 1000))} placeholder="Describe the ad — product, benefits, mood, call to action…" className="w-full resize-none rounded-xl border border-line bg-base/60 p-3 text-sm leading-relaxed text-ink outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15" />
            <div className="mt-1 text-right text-[11px] text-faint">{prompt.length} / 1,000</div>
            <button onClick={generate} disabled={busy} className="btn-sheen mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo py-2.5 text-sm font-semibold text-white disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate with AI
            </button>

            <p className="mb-2 mt-4 text-[12px] font-semibold text-ink-soft">AI Generated Creatives <span className="text-faint">(Variations)</span></p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {(campaign?.creative?.scripts?.length ? campaign.creative.scripts.slice(0, 4) : [0, 1, 2, 3]).map((_, i) => (
                <div key={i} className="relative h-28 w-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-brand/20 to-indigo/10 ring-1 ring-line">
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/60 px-1 text-[9px] text-white">▶ 0:{[30, 15, 20, 15][i % 4]}</span>
                  <Play className="absolute inset-0 m-auto h-5 w-5 text-white/70" />
                </div>
              ))}
            </div>
            {campaign?.creative && (
              <div className="mt-3 space-y-2 rounded-xl border border-line bg-surface/40 p-3 text-xs">
                {campaign.creative.hooks?.[0] && <p><span className="text-faint">Hook:</span> <span className="text-ink-soft">{campaign.creative.hooks[0]}</span></p>}
                {campaign.creative.adCopy?.[0] && <p><span className="text-faint">Ad copy:</span> <span className="text-ink-soft">{campaign.creative.adCopy[0]}</span></p>}
                {campaign.creative.ctas?.[0] && <p><span className="text-faint">CTA:</span> <span className="text-brand-light">{campaign.creative.ctas[0]}</span></p>}
              </div>
            )}
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">6. Platform &amp; Ad Setup</p>
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="space-y-1.5">
                {PLATFORMS.map((p) => {
                  const on = platforms.includes(p.k);
                  return (
                    <button key={p.k} onClick={() => setPlatforms((x) => (x.includes(p.k) ? x.filter((y) => y !== p.k) : [...x, p.k]))} className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface/50 px-2.5 py-1.5 text-left hover:border-brand/40">
                      <span className="truncate text-[11px] text-ink-soft">{p.label}</span>
                      <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-brand" : "bg-line")}><span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", on ? "left-[18px]" : "left-0.5")} /></span>
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2">
                <Field label="Ad Format"><select value={adFormat} onChange={(e) => setAdFormat(e.target.value)} className="sel">{FORMATS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Aspect Ratio"><select value={ratio} onChange={(e) => setRatio(e.target.value)} className="sel">{RATIOS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Quality"><select value={quality} onChange={(e) => setQuality(e.target.value)} className="sel">{QUALITIES.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="CTA (Call to Action)"><select value={cta} onChange={(e) => setCta(e.target.value)} className="sel">{CTAS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <button type="button" onClick={() => setShowAdv((v) => !v)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-surface py-1.5 text-[11px] text-muted hover:border-brand/40"><Plus className={cn("h-3.5 w-3.5 transition-transform", showAdv && "rotate-45")} /> {showAdv ? "Hide advanced settings" : "Advanced Settings"}</button>
                {showAdv && (
                  <div className="space-y-2 rounded-lg border border-line bg-surface/40 p-2">
                    <Field label="Start date"><input type="date" value={adv.startDate} onChange={(e) => setAdv({ ...adv, startDate: e.target.value })} className="sel" /></Field>
                    <Field label="Bid strategy"><select value={adv.bidStrategy} onChange={(e) => setAdv({ ...adv, bidStrategy: e.target.value })} className="sel">{["Lowest cost (auto)", "Cost cap", "Bid cap", "Target ROAS"].map((x) => <option key={x}>{x}</option>)}</select></Field>
                    <Field label="Frequency cap"><select value={adv.frequencyCap} onChange={(e) => setAdv({ ...adv, frequencyCap: e.target.value })} className="sel">{["No cap", "1 per day", "3 per week", "5 per week"].map((x) => <option key={x}>{x}</option>)}</select></Field>
                    <Field label="Placements"><select value={adv.placements} onChange={(e) => setAdv({ ...adv, placements: e.target.value })} className="sel">{["Automatic", "Feeds only", "Stories & Reels only", "Video in-stream only"].map((x) => <option key={x}>{x}</option>)}</select></Field>
                    <Field label="UTM / tracking tag"><input value={adv.utm} onChange={(e) => setAdv({ ...adv, utm: e.target.value.slice(0, 120) })} placeholder="utm_campaign=summer_sale" className="sel" /></Field>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ===== Right ===== */}
        <div className="space-y-4">
          <div className="card p-4">
            <p className="mb-2 text-sm font-semibold text-ink-soft">Ad Preview <span className="text-faint">({ratio.split(" ")[0]})</span></p>
            <div className="relative aspect-[9/16] max-h-[360px] overflow-hidden rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line">
              <div className="flex h-full flex-col items-center justify-center gap-2 text-faint"><Megaphone className="h-10 w-10" /><span className="px-6 text-center text-xs">{product ? `"${product}" ad preview` : "Your ad preview appears here"}</span></div>
              <span className="absolute right-3 top-3 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white">{quality.includes("4K") ? "4K" : "HD"}</span>
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink-soft"><TrendingUp className="h-4 w-4 text-brand-light" /> AI Campaign Insights <span className="text-faint">(Estimated)</span></p>
            <div className="grid grid-cols-2 gap-2">
              <Insight Icon={Users} v={fmtK(reach)} label="Estimated Reach" />
              <Insight Icon={MousePointerClick} v={fmtK(clicks)} label="Est. Clicks" />
              <Insight Icon={Filter} v={fmtK(conversions)} label="Est. Conversions" />
              <Insight Icon={BarChart3} v="~3.0x" label="Est. ROAS" />
            </div>
            <p className="mt-2 text-[10px] text-faint">Estimates modelled from your ₹{total.toLocaleString()} budget — actuals depend on creative &amp; platform.</p>
          </div>

          <div className="card p-4">
            <p className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-ink-soft"><Target className="h-4 w-4 text-brand-light" /> AI Recommendations</p>
            <div className="space-y-1.5 text-[12px]">
              <Rec>Use 9:16 and 1:1 formats for higher engagement</Rec>
              <Rec>Target age 18–34 for better conversion</Rec>
              <Rec>A/B test two hooks and CTAs</Rec>
              <Rec>Run for at least 7 days for stable results</Rec>
            </div>
          </div>

          {/* Launch / authorize */}
          {!campaign ? (
            <button onClick={generate} disabled={busy} className="btn-sheen flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light via-brand to-indigo py-4 text-sm font-bold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)] disabled:opacity-60">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Rocket className="h-5 w-5" />} Generate &amp; Launch Campaign
            </button>
          ) : launched ? (
            <div className="card border-teal/30 bg-teal/10 p-4 text-center text-sm text-teal"><CheckCircle2 className="mx-auto mb-1 h-6 w-6" /> Campaign authorized for launch by {campaign.launch?.authorizedBy}.</div>
          ) : (
            <div className="card space-y-2 border-amber/30 bg-amber/5 p-4">
              <p className="text-xs text-ink-soft">Campaign package is ready. Authorize to launch — nothing goes live without your name on it.</p>
              <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Your full name (authorizer)" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
              <button onClick={authorize} disabled={authing} className="btn-sheen flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo py-3 text-sm font-bold text-white disabled:opacity-60">
                {authing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Rocket className="h-5 w-5" />} Authorize &amp; Launch Campaign
              </button>
            </div>
          )}

          {error && <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
          <p className="text-center text-[10px] text-faint">Need the full dashboard? <Link href="/dashboard/insights" className="text-brand-light">View Performance →</Link></p>
        </div>
      </div>

      {modal !== "none" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setModal("none")} />
          <div className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-elevated p-5 shadow-2xl">
            <button type="button" onClick={() => setModal("none")} className="absolute right-4 top-4 text-faint hover:text-ink"><X className="h-4 w-4" /></button>
            {modal === "library" ? (
              <>
                <h3 className="font-display text-lg font-semibold text-ink">Campaign Library</h3>
                <p className="mb-3 text-xs text-muted">Your saved campaign packages. Open one to review or launch it.</p>
                {library === null ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-brand-light" /></div>
                  : library.length === 0 ? <p className="py-6 text-center text-sm text-muted">No campaigns yet — generate your first one.</p>
                  : (
                    <div className="space-y-2">
                      {library.map((c) => (
                        <button key={c.id} type="button" onClick={() => { setCampaign(c); setProduct(c.product || c.name); setModal("none"); }} className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 text-left hover:border-brand/50">
                          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{c.name}</span><span className="text-[11px] text-faint">{c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ""}</span></span>
                          <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium", c.launch?.authorized ? "bg-teal/15 text-teal" : "bg-amber/15 text-amber")}>{c.launch?.authorized ? "authorized" : c.status}</span>
                        </button>
                      ))}
                    </div>
                  )}
              </>
            ) : (
              <>
                <h3 className="font-display text-lg font-semibold text-ink">A/B Test</h3>
                {!campaign ? (
                  <>
                    <p className="mt-2 text-sm text-muted">Generate a campaign first — then you get two hooks and two calls to action to test against each other.</p>
                    <button type="button" onClick={() => { setModal("none"); void generate(); }} disabled={!canGo} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Rocket className="h-4 w-4" /> Generate campaign</button>
                    {!canGo && <p className="mt-2 text-xs text-faint">Enter a product name in step 1 first.</p>}
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-xs text-muted">Run both variants with an even budget split for at least 7 days, then keep the winner.</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {["A", "B"].map((v, i) => (
                        <div key={v} className="rounded-xl border border-line bg-surface p-3">
                          <p className="mb-1.5 text-xs font-bold text-brand-light">Variant {v}</p>
                          <p className="text-[11px] text-faint">Hook</p>
                          <p className="mb-2 text-sm text-ink-soft">{campaign.creative.hooks[i] || campaign.creative.hooks[0] || "—"}</p>
                          <p className="text-[11px] text-faint">Call to action</p>
                          <p className="mb-2 text-sm text-ink-soft">{campaign.creative.ctas[i] || campaign.creative.ctas[0] || cta}</p>
                          <p className="text-[11px] text-faint">Budget</p>
                          <p className="text-sm text-ink-soft">₹{Math.round((Number(daily) || 0) / 2).toLocaleString()}/day</p>
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => {
                      const txt = ["A", "B"].map((v, i) => `Variant ${v}\nHook: ${campaign.creative.hooks[i] || campaign.creative.hooks[0] || ""}\nCTA: ${campaign.creative.ctas[i] || campaign.creative.ctas[0] || cta}\nBudget: ₹${Math.round((Number(daily) || 0) / 2)}/day`).join("\n\n");
                      void navigator.clipboard?.writeText(txt);
                      setModal("none");
                    }} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm text-ink-soft hover:border-brand/40">Copy test plan</button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function HeaderBtn({ Icon, children, onClick, href }: { Icon: typeof Megaphone; children: React.ReactNode; onClick?: () => void; href?: string }) {
  const cls = "inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink-soft hover:border-brand/40";
  if (href) return <Link href={href} className={cls}><Icon className="h-4 w-4" /> {children}</Link>;
  return <button type="button" onClick={onClick} className={cls}><Icon className="h-4 w-4" /> {children}</button>;
}
function CTab({ active, onClick, Icon, children }: { active: boolean; onClick: () => void; Icon: typeof Video; children: React.ReactNode }) {
  return <button onClick={onClick} className={cn("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors", active ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "border border-line bg-surface text-muted hover:text-ink-soft")}><Icon className="h-3 w-3" /> {children}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-[11px]"><span className="mb-0.5 block text-muted">{label}</span>{children}</label>;
}
function Insight({ Icon, v, label }: { Icon: typeof Users; v: string; label: string }) {
  return <div className="rounded-xl border border-line bg-surface/50 p-2.5"><Icon className="h-4 w-4 text-brand-light" /><p className="mt-1 font-display text-lg font-bold text-ink">{v}</p><p className="text-[10px] text-muted">{label}</p></div>;
}
function Rec({ children }: { children: React.ReactNode }) {
  return <p className="flex items-start gap-1.5 text-ink-soft"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" /> {children}</p>;
}
