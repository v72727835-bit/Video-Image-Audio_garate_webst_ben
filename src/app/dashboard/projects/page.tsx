"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Wand2, Loader2, Film, Clock, Music2, Captions, X, AlertCircle } from "lucide-react";
import { StatusChip } from "@/components/projects/StatusChip";
import { cn } from "@/lib/cn";

interface Item {
  id: string;
  title: string;
  status: string;
  aspectRatio: string;
  scenes: number;
  seconds: number;
  done: number;
  final: { url: string; mock: boolean } | null;
  updatedAt: string;
}

const tones = [
  { k: "cinematic", label: "Cinematic" },
  { k: "calm", label: "Calm" },
  { k: "upbeat", label: "Upbeat" },
  { k: "dramatic", label: "Dramatic" },
];
const ratios = ["16:9", "9:16", "1:1"];

export default function ProjectsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [brief, setBrief] = useState("");
  const [tone, setTone] = useState("cinematic");
  const [aspect, setAspect] = useState("16:9");
  const [count, setCount] = useState(5);
  const [secs, setSecs] = useState(4);
  const [music, setMusic] = useState(true);
  const [captions, setCaptions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/projects")
      .then((r) => r.json())
      .then((d) => setItems(d.items || []))
      .finally(() => setLoading(false));
  }, []);

  async function create() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brief, tone, aspectRatio: aspect, sceneCount: count, sceneSeconds: secs, music, captions }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error || "Could not create the project.");
    router.push(`/dashboard/projects/${data.project.id}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Projects</h1>
          <p className="mt-1.5 text-sm text-muted">
            Turn a brief into a script, a storyboard and a finished MP4 — you stay in control at every step.
          </p>
        </div>
        <button
          onClick={() => setOpen(true)}
          className="btn-sheen inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-5 text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.9)]"
        >
          <Plus className="h-4 w-4" /> New project
        </button>
      </div>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-44 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/15 text-brand-light">
            <Film className="h-6 w-6" />
          </span>
          <p className="mt-4 font-display text-lg font-semibold text-ink">No projects yet</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            Describe a video in a sentence or two. We&apos;ll draft the script and storyboard for you to edit.
          </p>
          <button onClick={() => setOpen(true)} className="mt-5 rounded-full border border-line px-5 py-2 text-sm text-ink-soft hover:border-brand/40">
            Start your first project
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((p) => (
            <Link key={p.id} href={`/dashboard/projects/${p.id}`} className="card group p-5 transition-all hover:-translate-y-0.5 hover:border-brand/40">
              <div className="flex items-start justify-between gap-2">
                <h3 className="line-clamp-2 font-display text-base font-semibold text-ink">{p.title}</h3>
                <StatusChip status={p.status} />
              </div>
              <div className="mt-4 flex items-center gap-4 text-xs text-muted">
                <span className="inline-flex items-center gap-1"><Film className="h-3.5 w-3.5" /> {p.scenes} scenes</span>
                <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {p.seconds}s</span>
                <span>{p.aspectRatio}</span>
              </div>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-brand-light to-indigo transition-all"
                  style={{ width: `${p.scenes ? (p.done / p.scenes) * 100 : 0}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-faint">
                {p.final ? "Final video ready" : `${p.done}/${p.scenes} scenes rendered`} · updated{" "}
                {new Date(p.updatedAt).toLocaleDateString()}
              </p>
            </Link>
          ))}
        </div>
      )}

      {/* new project dialog */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => !busy && setOpen(false)} />
          <div className="relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-line bg-elevated p-6 shadow-2xl sm:rounded-2xl">
            <button onClick={() => setOpen(false)} className="absolute right-4 top-4 text-faint hover:text-ink">
              <X className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-ink">New project</h2>
            <p className="mt-1 text-sm text-muted">Nothing is charged until you choose to render.</p>

            <label className="mb-1.5 mt-5 block text-sm font-medium text-ink-soft">What is the video about?</label>
            <textarea
              rows={4}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="A lone astronaut walks across a violet alien beach at golden hour. She finds a glowing crystal. The sky opens up."
              className="w-full resize-none rounded-xl border border-line bg-base/60 p-3 text-sm text-ink placeholder:text-faint outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
            <p className="mt-1 text-xs text-faint">Tip: one sentence per moment gives you one scene per sentence.</p>

            <Group label="Tone">
              {tones.map((t) => (
                <Pill key={t.k} active={tone === t.k} onClick={() => setTone(t.k)}>{t.label}</Pill>
              ))}
            </Group>
            <Group label="Format">
              {ratios.map((r) => (
                <Pill key={r} active={aspect === r} onClick={() => setAspect(r)}>{r}</Pill>
              ))}
            </Group>
            <div className="grid grid-cols-2 gap-4">
              <Group label="Scenes">
                {[3, 4, 5, 6, 8].map((n) => (
                  <Pill key={n} active={count === n} onClick={() => setCount(n)}>{n}</Pill>
                ))}
              </Group>
              <Group label="Seconds / scene">
                {[3, 4, 5, 6, 8].map((n) => (
                  <Pill key={n} active={secs === n} onClick={() => setSecs(n)}>{n}s</Pill>
                ))}
              </Group>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <Toggle on={music} onClick={() => setMusic((v) => !v)} icon={<Music2 className="h-3.5 w-3.5" />}>Music bed</Toggle>
              <Toggle on={captions} onClick={() => setCaptions((v) => !v)} icon={<Captions className="h-3.5 w-3.5" />}>Captions</Toggle>
            </div>

            {error && (
              <p className="mt-4 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
                <AlertCircle className="h-4 w-4" /> {error}
              </p>
            )}

            <button
              onClick={create}
              disabled={busy || brief.trim().length < 10}
              className="btn-sheen mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.9)] disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {busy ? "Drafting your storyboard…" : "Draft script & storyboard"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-5">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
        active ? "bg-brand/20 text-ink ring-1 ring-brand/40" : "border border-line bg-surface text-muted hover:text-ink-soft"
      )}
    >
      {children}
    </button>
  );
}

function Toggle({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all",
        on ? "border-brand/50 bg-brand/15 text-ink" : "border-line text-muted hover:text-ink-soft"
      )}
    >
      {icon} {children}
    </button>
  );
}
