"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Wand2, Loader2, Plus, Trash2, AlertCircle, Zap, ScrollText, Copy, Check, Info, Music2, Captions, Save,
} from "lucide-react";
import { useAppDispatch } from "@/store/hooks";
import { fetchMe } from "@/store/slices/authSlice";
import { SceneCard } from "@/components/projects/SceneCard";
import { FinalPanel } from "@/components/projects/FinalPanel";
import { StatusChip } from "@/components/projects/StatusChip";
import type { ProjectView, Scene, Estimate } from "@/components/projects/types";
import { cn } from "@/lib/cn";

const JSON_H = { "Content-Type": "application/json" };
const UPGRADE_CODES = ["plan_expired", "insufficient_credits", "model_not_in_plan", "daily_cap"];

interface Banner {
  type: "error" | "ok";
  text: string;
  code?: string;
}

export default function ProjectStudio() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const dispatch = useAppDispatch();

  const [project, setProject] = useState<ProjectView | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [estimateError, setEstimateError] = useState<{ message: string; code: string } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Partial<Scene>>>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { sid?: string; message: string }>(null);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const prev = useRef("");

  const load = useCallback(
    async (withEstimate = true) => {
      const res = await fetch(`/api/projects/${id}${withEstimate ? "?estimate=1" : ""}`);
      if (res.status === 404) return setNotFound(true);
      const d = await res.json();
      setProject(d.project);
      if (withEstimate) {
        setEstimate(d.estimate || null);
        setEstimateError(d.estimateError || null);
      }
    },
    [id]
  );

  useEffect(() => {
    load(true);
  }, [load]);

  const status = project?.status;
  useEffect(() => {
    if (!status) return;
    const live = status === "rendering" || status === "assembling";
    if (!live) {
      if (prev.current === "rendering" || prev.current === "assembling") {
        load(true);
        dispatch(fetchMe());
      }
      prev.current = status;
      return;
    }
    prev.current = status;
    const t = setInterval(() => load(false), 2000);
    return () => clearInterval(t);
  }, [status, load, dispatch]);

  const dirty = Object.keys(drafts).length > 0;
  const live = status === "rendering" || status === "assembling";

  function fail(data: { error?: string; code?: string }) {
    setBanner({ type: "error", text: data.error || "Something went wrong.", code: data.code });
  }

  async function patch(body: Record<string, unknown>) {
    const res = await fetch(`/api/projects/${id}`, { method: "PATCH", headers: JSON_H, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) {
      fail(data);
      return false;
    }
    setProject(data.project);
    load(true);
    return true;
  }

  async function saveDrafts() {
    if (!dirty) return true;
    const scenes = Object.entries(drafts).map(([sid, d]) => ({ sid, ...d }));
    const ok = await patch({ scenes });
    if (ok) setDrafts({});
    return ok;
  }

  async function render(confirmed = false) {
    setBusy(true);
    setBanner(null);
    try {
      if (!(await saveDrafts())) return;
      const res = await fetch(`/api/projects/${id}/render`, { method: "POST", headers: JSON_H, body: JSON.stringify({ confirm: confirmed }) });
      const data = await res.json();
      if (res.status === 409 && data.code === "confirm_required") return setConfirm({ message: data.error });
      if (!res.ok) return fail(data);
      setConfirm(null);
      load(false);
    } finally {
      setBusy(false);
    }
  }

  async function regenerate(sid: string, confirmed = false) {
    setBusy(true);
    setBanner(null);
    try {
      if (!(await saveDrafts())) return;
      const res = await fetch(`/api/projects/${id}/scenes/${sid}`, { method: "POST", headers: JSON_H, body: JSON.stringify({ confirm: confirmed }) });
      const data = await res.json();
      if (res.status === 409 && data.code === "confirm_required") return setConfirm({ sid, message: data.error });
      if (!res.ok) return fail(data);
      setConfirm(null);
      load(false);
    } finally {
      setBusy(false);
    }
  }

  async function useVersion(sid: string, version: number) {
    const res = await fetch(`/api/projects/${id}/scenes/${sid}`, { method: "PATCH", headers: JSON_H, body: JSON.stringify({ useVersion: version }) });
    const data = await res.json();
    if (!res.ok) return fail(data);
    setProject(data.project);
    setBanner({ type: "ok", text: `Switched to version ${version}. Rebuild the video to use it.` });
    load(true);
  }

  async function publish(action: "request" | "revoke") {
    setBusy(true);
    const res = await fetch(`/api/projects/${id}/publish`, { method: "POST", headers: JSON_H, body: JSON.stringify({ action }) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return fail(data);
    setProject(data.project);
  }

  async function remove() {
    if (!confirmDelete()) return;
    const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
    if (res.ok) router.push("/dashboard/projects");
    else fail(await res.json());
  }
  const confirmDelete = () => window.confirm("Delete this project and all its videos? This can't be undone.");

  if (notFound) {
    return (
      <div className="card px-6 py-16 text-center">
        <p className="font-display text-lg font-semibold text-ink">Project not found</p>
        <Link href="/dashboard/projects" className="mt-3 inline-block text-sm text-brand-light">← Back to projects</Link>
      </div>
    );
  }
  if (!project) {
    return <div className="space-y-4"><div className="skeleton h-12 w-1/2 rounded-xl" /><div className="skeleton h-64 rounded-2xl" /></div>;
  }

  const doneCount = project.scenes.filter((s) => s.status === "done").length;
  const pendingCount = project.scenes.length - doneCount;
  const perScene = new Map(estimate?.perScene.map((p) => [p.index, p.credits]) || []);
  const renderLabel = pendingCount > 0 ? `Generate ${pendingCount} scene${pendingCount > 1 ? "s" : ""}` : project.final ? "Rebuild final video" : "Build final video";
  const upgrade = banner?.code && UPGRADE_CODES.includes(banner.code);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/projects" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Projects
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <input
            defaultValue={project.title}
            key={project.title}
            disabled={live}
            onBlur={(e) => e.target.value.trim() && e.target.value !== project.title && patch({ title: e.target.value })}
            className="min-w-0 flex-1 rounded-lg bg-transparent font-display text-2xl font-bold tracking-tight text-ink outline-none focus:bg-surface/60 focus:px-2 sm:text-3xl"
          />
          <StatusChip status={project.status} />
          <button onClick={remove} disabled={live} className="rounded-lg p-2 text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50" title="Delete project">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1.5 line-clamp-2 text-sm text-muted">{project.brief}</p>
      </div>

      {banner && (
        <div className={cn("flex items-start gap-2 rounded-xl border px-4 py-3 text-sm", banner.type === "ok" ? "border-teal/30 bg-teal/10 text-teal" : "border-danger/30 bg-danger/10 text-danger")}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{banner.text}</span>
          {upgrade && <Link href="/dashboard/billing" className="shrink-0 font-medium underline">Go to billing</Link>}
        </div>
      )}
      {project.status === "failed" && project.error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {project.error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        {/* ---------- main column ---------- */}
        <div className="min-w-0 space-y-5">
          {project.final && <FinalPanel project={project} onPublish={publish} busy={busy} />}

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-faint">
              Storyboard · {project.scenes.length} scenes · {project.scenes.reduce((s, x) => s + (drafts[x.sid]?.duration ?? x.duration), 0)}s
            </h2>
            {dirty && (
              <button onClick={saveDrafts} className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/10 px-3.5 py-1.5 text-xs font-medium text-brand-light">
                <Save className="h-3.5 w-3.5" /> Save changes
              </button>
            )}
          </div>

          {project.scenes.map((s) => (
            <SceneCard
              key={s.sid}
              scene={s}
              draft={drafts[s.sid] || {}}
              onDraft={(p) => setDrafts((d) => ({ ...d, [s.sid]: { ...d[s.sid], ...p } }))}
              onRegenerate={() => regenerate(s.sid)}
              onUseVersion={(v) => useVersion(s.sid, v)}
              onRemove={() => patch({ removeSid: s.sid })}
              locked={live || busy}
              canRemove={project.scenes.length > 1}
              estCredits={perScene.get(s.index)}
            />
          ))}

          {project.scenes.length < 8 && (
            <button
              onClick={() => patch({ addScene: {} })}
              disabled={live}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-4 text-sm text-muted transition-colors hover:border-brand/40 hover:text-ink disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Add scene
            </button>
          )}

          <details className="card group">
            <summary className="flex cursor-pointer items-center gap-2 p-4 text-sm font-medium text-ink">
              <ScrollText className="h-4 w-4 text-brand-light" /> Full script
              <span className="ml-auto text-xs font-normal text-faint">read-only · edit the scenes above</span>
            </summary>
            <div className="border-t border-line p-4">
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink-soft">{project.script}</pre>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(project.script);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs text-ink-soft hover:border-brand/40"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-teal" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy script"}
              </button>
            </div>
          </details>
        </div>

        {/* ---------- sidebar ---------- */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="card space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-accent" />
              <h3 className="font-display text-base font-semibold text-ink">Render</h3>
            </div>

            {live ? (
              <div className="space-y-3">
                <p className="flex items-center gap-2 text-sm text-amber">
                  <Loader2 className="h-4 w-4 animate-spin" /> {project.step || "Working…"}
                </p>
                <div className="h-2 w-full overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand-light to-indigo transition-all duration-500"
                    style={{ width: `${project.status === "assembling" ? 92 : Math.max(6, (doneCount / project.scenes.length) * 85)}%` }}
                  />
                </div>
                <p className="text-xs text-faint">
                  {doneCount}/{project.scenes.length} scenes done. You can leave this page — the render continues.
                </p>
              </div>
            ) : (
              <>
                {estimate && (
                  <div className="space-y-2 rounded-xl border border-line bg-base/40 p-3.5 text-sm">
                    <Row label={`Scenes (${estimate.perScene.length})`} value={`${estimate.scenes} cr`} />
                    {project.music && <Row label="Music bed" value={`${estimate.music} cr`} />}
                    {project.voice && <Row label="Narration" value={`${estimate.voice} cr`} />}
                    <div className="border-t border-line pt-2">
                      <Row label="Estimated total" value={`${estimate.total} cr`} strong />
                    </div>
                    <Row label="Your balance" value={`${estimate.balance.toLocaleString()} cr`} muted />
                    <p className="pt-1 text-[11px] leading-relaxed text-faint">
                      Credits are held first and only the real amount is charged. If a scene fails, its credits come straight back.
                    </p>
                  </div>
                )}
                {estimate?.demo && (
                  <p className="flex items-start gap-1.5 text-[11px] text-accent">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Demo engine: clips are generated placeholders. Real footage turns on when a provider key is added.
                  </p>
                )}
                {estimateError && (
                  <p className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {estimateError.message}
                  </p>
                )}
                {estimate && estimate.balance < estimate.total && (
                  <p className="text-xs text-danger">
                    You need {estimate.total - estimate.balance} more credits. <Link href="/dashboard/billing" className="underline">Get credits</Link>
                  </p>
                )}
                <button
                  onClick={() => render(false)}
                  disabled={busy || project.scenes.length === 0}
                  className="btn-sheen flex h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.9)] disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                  {renderLabel}
                  {estimate && estimate.total > 0 && <span className="text-white/70">· {estimate.total} cr</span>}
                </button>
              </>
            )}
          </div>

          <div className="card space-y-4 p-5">
            <h3 className="font-display text-base font-semibold text-ink">Settings</h3>
            <div>
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">Tone (music &amp; look)</p>
              <div className="flex flex-wrap gap-1.5">
                {(["cinematic", "calm", "upbeat", "dramatic"] as const).map((t) => (
                  <Chip key={t} active={project.tone === t} disabled={live} onClick={() => patch({ tone: t })}>{t}</Chip>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">Format</p>
              <div className="flex gap-1.5">
                {(["16:9", "9:16", "1:1"] as const).map((r) => (
                  <Chip key={r} active={project.aspectRatio === r} disabled={live} onClick={() => patch({ aspectRatio: r })}>{r}</Chip>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Switch on={project.music} disabled={live} onClick={() => patch({ music: !project.music })} icon={<Music2 className="h-3.5 w-3.5" />}>Music</Switch>
              <Switch on={project.captions} disabled={live} onClick={() => patch({ captions: !project.captions })} icon={<Captions className="h-3.5 w-3.5" />}>Captions</Switch>
            </div>
          </div>
        </aside>
      </div>

      {/* cost confirmation */}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setConfirm(null)} />
          <div className="relative w-full max-w-sm rounded-2xl border border-line bg-elevated p-6 shadow-2xl">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/15 text-accent"><Zap className="h-5 w-5" /></span>
            <h3 className="mt-4 font-display text-lg font-semibold text-ink">Confirm this render</h3>
            <p className="mt-1.5 text-sm text-muted">{confirm.message}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setConfirm(null)} className="rounded-full border border-line px-4 py-2 text-sm text-ink-soft hover:bg-white/5">Cancel</button>
              <button onClick={() => (confirm.sid ? regenerate(confirm.sid, true) : render(true))} className="rounded-full bg-gradient-to-r from-brand-light to-indigo px-5 py-2 text-sm font-medium text-white">
                Yes, render
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={cn("text-xs", muted ? "text-faint" : "text-muted")}>{label}</span>
      <span className={cn(strong ? "font-display text-base font-bold text-ink" : "text-sm text-ink-soft")}>{value}</span>
    </div>
  );
}

function Chip({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn("rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition-all disabled:opacity-50", active ? "bg-brand/20 text-ink ring-1 ring-brand/40" : "border border-line bg-surface text-muted hover:text-ink-soft")}
    >
      {children}
    </button>
  );
}

function Switch({ on, disabled, onClick, icon, children }: { on: boolean; disabled?: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all disabled:opacity-50", on ? "border-brand/50 bg-brand/15 text-ink" : "border-line text-muted hover:text-ink-soft")}
    >
      {icon} {children}
    </button>
  );
}
