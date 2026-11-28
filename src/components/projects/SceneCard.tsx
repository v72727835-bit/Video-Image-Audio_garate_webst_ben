"use client";

import { useState } from "react";
import { RefreshCw, History, Trash2, ChevronDown, Film, AlertTriangle, Check, X, Loader2 } from "lucide-react";
import { StatusChip, QcBadge } from "./StatusChip";
import type { Scene } from "./types";
import { cn } from "@/lib/cn";

const inputCls =
  "w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand/50 focus:ring-2 focus:ring-brand/15 disabled:opacity-60";

export function SceneCard({
  scene,
  draft,
  onDraft,
  onRegenerate,
  onUseVersion,
  onRemove,
  locked,
  canRemove,
  estCredits,
}: {
  scene: Scene;
  draft: Partial<Scene>;
  onDraft: (patch: Partial<Scene>) => void;
  onRegenerate: () => void;
  onUseVersion: (version: number) => void;
  onRemove: () => void;
  locked: boolean;
  canRemove: boolean;
  estCredits?: number;
}) {
  const [showQc, setShowQc] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const v = { ...scene, ...draft };
  const generating = scene.status === "generating";

  return (
    <div className="card overflow-hidden">
      <div className="grid gap-0 md:grid-cols-[300px_1fr]">
        {/* preview */}
        <div className="relative aspect-video bg-black/40 md:aspect-auto md:min-h-[210px]">
          {scene.clipUrl && scene.status !== "pending" ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video
              key={scene.clipUrl}
              src={`${scene.clipUrl}#t=0.1`}
              controls
              preload="metadata"
              playsInline
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full min-h-[170px] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-brand/15 via-surface to-indigo/10 text-faint">
              {generating ? (
                <Loader2 className="h-6 w-6 animate-spin text-brand-light" />
              ) : (
                <Film className="h-6 w-6" />
              )}
              <span className="text-xs">{generating ? "Generating…" : "Not rendered yet"}</span>
            </div>
          )}
          <span className="absolute left-3 top-3 rounded-md bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
            Scene {scene.index + 1}
          </span>
          {scene.mock && scene.clipUrl && (
            <span className="absolute right-3 top-3 rounded-md bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-accent ring-1 ring-accent/30">
              Demo
            </span>
          )}
        </div>

        {/* editor */}
        <div className="space-y-3 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-faint">Title</label>
              <input
                className={inputCls}
                value={v.title}
                disabled={locked}
                onChange={(e) => onDraft({ title: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-faint">Length</label>
              <select
                className={inputCls}
                value={v.duration}
                disabled={locked}
                onChange={(e) => onDraft({ duration: Number(e.target.value) })}
              >
                {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}s
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-faint">
              Narration / caption
            </label>
            <textarea
              rows={2}
              className={cn(inputCls, "resize-none")}
              value={v.narration}
              disabled={locked}
              onChange={(e) => onDraft({ narration: e.target.value })}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-faint">
                Visual prompt
              </label>
              <textarea
                rows={3}
                className={cn(inputCls, "resize-none")}
                value={v.prompt}
                disabled={locked}
                onChange={(e) => onDraft({ prompt: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-faint">Camera</label>
              <textarea
                rows={3}
                className={cn(inputCls, "resize-none")}
                value={v.camera}
                disabled={locked}
                onChange={(e) => onDraft({ camera: e.target.value })}
              />
            </div>
          </div>

          {scene.status === "failed" && scene.error && (
            <p className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {scene.error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <StatusChip status={scene.status} />
            {scene.qc && (
              <button onClick={() => setShowQc((x) => !x)} className="inline-flex items-center gap-1">
                <QcBadge score={scene.qc.score} passed={scene.qc.passed} />
                <ChevronDown className={cn("h-3 w-3 text-faint transition-transform", showQc && "rotate-180")} />
              </button>
            )}
            {scene.model && scene.status === "done" && (
              <span className="text-[11px] text-faint">
                {scene.model} · {scene.creditsUsed} cr
              </span>
            )}

            <div className="ml-auto flex items-center gap-1.5">
              {scene.versions.length > 1 && (
                <button
                  onClick={() => setShowVersions((x) => !x)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-soft hover:border-brand/40"
                >
                  <History className="h-3.5 w-3.5" /> {scene.versions.length} versions
                </button>
              )}
              <button
                onClick={onRegenerate}
                disabled={locked}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-ink-soft transition-colors hover:border-brand/40 hover:text-ink disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {scene.clipUrl ? "Regenerate" : "Generate"}
                {estCredits !== undefined && <span className="text-faint">· {estCredits} cr</span>}
              </button>
              {canRemove && (
                <button
                  onClick={onRemove}
                  disabled={locked}
                  className="rounded-lg p-1.5 text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                  title="Remove scene"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {showQc && scene.qc && (
            <ul className="space-y-1 rounded-lg border border-line bg-base/40 p-3">
              {scene.qc.checks.map((c) => (
                <li key={c.name} className="flex items-center gap-2 text-xs">
                  {c.pass ? <Check className="h-3.5 w-3.5 text-teal" /> : <X className="h-3.5 w-3.5 text-danger" />}
                  <span className="text-ink-soft">{c.name.replace("_", " ")}</span>
                  <span className="text-faint">{c.detail}</span>
                </li>
              ))}
            </ul>
          )}

          {showVersions && (
            <ul className="space-y-1.5 rounded-lg border border-line bg-base/40 p-3">
              {scene.versions
                .slice()
                .reverse()
                .map((ver) => (
                  <li key={ver.version} className="flex items-center gap-3 text-xs">
                    <span className="w-8 font-semibold text-ink">v{ver.version}</span>
                    <span className="text-faint">{ver.model}</span>
                    <QcBadge score={ver.qcScore} passed={ver.qcScore >= 60} />
                    <a href={ver.clipUrl} target="_blank" rel="noreferrer" className="text-brand-light hover:text-brand">
                      Preview
                    </a>
                    <span className="ml-auto">
                      {ver.active ? (
                        <span className="text-teal">In use</span>
                      ) : (
                        <button
                          onClick={() => onUseVersion(ver.version)}
                          disabled={locked}
                          className="rounded-md border border-line px-2 py-1 text-ink-soft hover:border-brand/40 disabled:opacity-50"
                        >
                          Use this version
                        </button>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
