"use client";

import { useState } from "react";
import { Megaphone, Loader2, Wand2, AlertCircle, Check, Target, Users, Wallet, Sparkles, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";

const GOALS = [
  { key: "sales", label: "Product sales" },
  { key: "awareness", label: "Brand awareness" },
  { key: "leads", label: "Lead generation" },
  { key: "installs", label: "App installs" },
  { key: "traffic", label: "Website traffic" },
  { key: "engagement", label: "Engagement" },
];
const PLATFORMS = ["YouTube", "Instagram", "Facebook", "Google", "LinkedIn", "TikTok"];

interface Creative { hooks: string[]; scripts: string[]; ctas: string[]; adCopy: string[] }
interface Campaign { id: string; name: string; status: string; creative: Creative; launch?: { authorized?: boolean; authorizedBy?: string } }

export default function AdsPage() {
  const [goal, setGoal] = useState("sales");
  const [product, setProduct] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("India");
  const [interests, setInterests] = useState("");
  const [daily, setDaily] = useState("1000");
  const [days, setDays] = useState("30");
  const [platforms, setPlatforms] = useState<string[]>(["YouTube", "Instagram"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [authName, setAuthName] = useState("");
  const [authing, setAuthing] = useState(false);

  const canGo = !busy && product.trim().length >= 2;

  async function generate() {
    if (!canGo) return;
    setBusy(true);
    setError(null);
    setCampaign(null);
    try {
      const r = await fetch("/api/campaign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: product,
          goal,
          product,
          category,
          audience: { location, interests: interests.split(",").map((s) => s.trim()).filter(Boolean) },
          budget: { daily: Number(daily) || 0, total: (Number(daily) || 0) * (Number(days) || 0), days: Number(days) || 30 },
          platforms,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not build the campaign");
      setCampaign(d.campaign);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function authorize() {
    if (!campaign || authName.trim().length < 2) return;
    setAuthing(true);
    const r = await fetch(`/api/campaign/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "authorize-launch", authorizedBy: authName }),
    });
    if (r.ok) setCampaign((await r.json()).campaign);
    setAuthing(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Ad Campaign Studio</h1>
        <p className="mt-1.5 text-sm text-muted">Turn a product and a goal into a ready ad package. Nothing is launched without your authorization.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Setup */}
        <div className="space-y-5">
          <div className="card p-5">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><Target className="h-4 w-4 text-brand-light" /> Goal</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {GOALS.map((g) => (
                <button key={g.key} onClick={() => setGoal(g.key)} className={cn("rounded-lg border px-3 py-2 text-xs font-medium", goal === g.key ? "border-brand/50 bg-brand/15 text-brand-light" : "border-line text-muted hover:text-ink-soft")}>{g.label}</button>
              ))}
            </div>
          </div>

          <div className="card space-y-3 p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Sparkles className="h-4 w-4 text-brand-light" /> Product</p>
            <input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Product name (e.g. GlowDerm Face Cream)" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category (e.g. Skincare)" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
          </div>

          <div className="card space-y-3 p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Users className="h-4 w-4 text-brand-light" /> Audience</p>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location (e.g. India)" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
            <input value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="Interests, comma separated (e.g. Skincare, Beauty)" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
          </div>

          <div className="card p-5">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><Wallet className="h-4 w-4 text-brand-light" /> Budget &amp; platforms</p>
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">Daily (₹)</label>
                <input value={daily} onChange={(e) => setDaily(e.target.value)} type="number" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
              </div>
              <div className="flex-1">
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">Days</label>
                <input value={days} onChange={(e) => setDays(e.target.value)} type="number" className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <button key={p} onClick={() => setPlatforms((x) => (x.includes(p) ? x.filter((y) => y !== p) : [...x, p]))} className={cn("rounded-lg border px-3 py-1.5 text-xs", platforms.includes(p) ? "border-brand/50 bg-brand/15 text-brand-light" : "border-line text-muted")}>{p}</button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">Estimated total: ₹{((Number(daily) || 0) * (Number(days) || 0)).toLocaleString()}</p>
          </div>

          <button onClick={generate} disabled={!canGo} className="btn-sheen inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-medium text-white disabled:opacity-50">
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Building…</> : <><Wand2 className="h-4 w-4" /> Generate campaign</>}
          </button>
          {error && <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
        </div>

        {/* Creative output */}
        <div className="card p-5">
          {!campaign ? (
            <div className="flex h-full min-h-60 flex-col items-center justify-center text-center text-sm text-muted">
              <Megaphone className="mb-2 h-8 w-8 text-faint" />
              Your AI ad package will appear here.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <p className="font-display text-lg font-bold text-ink">{campaign.name}</p>
                <span className={cn("rounded-md px-2 py-1 text-xs font-semibold", campaign.status === "approved" ? "bg-teal/15 text-teal" : "bg-brand/15 text-brand-light")}>{campaign.status}</span>
              </div>

              <Section title="Hooks">{campaign.creative.hooks.map((h, i) => <li key={i}>{h}</li>)}</Section>
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-faint">30-second script</p>
                <pre className="whitespace-pre-wrap rounded-lg border border-line bg-base/50 p-3 text-xs text-ink-soft">{campaign.creative.scripts[0]}</pre>
              </div>
              <Section title="Ad copy">{campaign.creative.adCopy.map((h, i) => <li key={i}>{h}</li>)}</Section>
              <Section title="Call to action">{campaign.creative.ctas.map((h, i) => <li key={i}>{h}</li>)}</Section>

              <div className="rounded-xl border border-amber/30 bg-amber/5 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-amber"><ShieldCheck className="h-4 w-4" /> Authorize before launch</p>
                <p className="mt-1 text-xs text-ink-soft">Generate the actual video/images in the Product or Video studio, then authorize here. This platform never spends ad money or posts without your explicit go-ahead.</p>
                {campaign.launch?.authorized ? (
                  <p className="mt-3 flex items-center gap-2 text-sm text-teal"><Check className="h-4 w-4" /> Authorized by {campaign.launch.authorizedBy}</p>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Type your name to authorize" className="flex-1 rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50" />
                    <button onClick={authorize} disabled={authing || authName.trim().length < 2} className="inline-flex items-center gap-1 rounded-lg bg-brand/20 px-3 text-sm font-medium text-brand-light hover:bg-brand/30 disabled:opacity-50">
                      {authing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Authorize
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-faint">{title}</p>
      <ul className="list-disc space-y-1 pl-4 text-sm text-ink-soft">{children}</ul>
    </div>
  );
}
