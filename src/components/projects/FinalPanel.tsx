"use client";

import { Download, FileText, Share2, Copy, Check, Clock, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import type { ProjectView } from "./types";
import { QcBadge } from "./StatusChip";

export function FinalPanel({
  project,
  onPublish,
  busy,
}: {
  project: ProjectView;
  onPublish: (action: "request" | "revoke") => void;
  busy: boolean;
}) {
  const f = project.final;
  const [copied, setCopied] = useState(false);
  if (!f) return null;

  const share = project.publish.shareUrl
    ? (typeof window !== "undefined" ? window.location.origin : "") + project.publish.shareUrl
    : "";

  return (
    <div className="card overflow-hidden">
      <div className="relative bg-black">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          key={f.url}
          src={`${f.url}#t=0.1`}
          controls
          playsInline
          preload="metadata"
          className="mx-auto max-h-[420px] w-full bg-black object-contain"
        />
        {f.mock && (
          <span className="absolute right-3 top-3 rounded-md bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-accent ring-1 ring-accent/30">
            Demo render
          </span>
        )}
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-md bg-teal/15 px-2 py-0.5 font-medium text-teal">Final video v{f.version}</span>
          <span>{Math.round(f.duration)}s</span>
          <span>·</span>
          <span>{(f.size / 1024 / 1024).toFixed(2)} MB</span>
          <span>·</span>
          <span>{f.hasAudio ? "with audio" : "no audio"}</span>
          <span>·</span>
          <span>
            captions {f.captions === "burned" ? "burned in" : f.captions === "srt_only" ? "as .srt file" : "off"}
          </span>
          {f.qc && <QcBadge score={f.qc.score} passed={f.qc.passed} />}
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={`${f.url}?download=1`}
            className="btn-sheen inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-5 text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.9)]"
          >
            <Download className="h-4 w-4" /> Download MP4
          </a>
          {f.srtUrl && (
            <a
              href={`${f.srtUrl}?download=1`}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-sm text-ink-soft hover:border-brand/40"
            >
              <FileText className="h-4 w-4" /> Captions (.srt)
            </a>
          )}
        </div>

        {f.qc && (
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {f.qc.checks.map((c) => (
              <li key={c.name} className="flex items-center gap-2 text-xs">
                {c.pass ? <Check className="h-3.5 w-3.5 text-teal" /> : <X className="h-3.5 w-3.5 text-danger" />}
                <span className="text-ink-soft">{c.name.replace("_", " ")}</span>
                <span className="truncate text-faint">{c.detail}</span>
              </li>
            ))}
          </ul>
        )}

        {/* publishing gate */}
        <div className="rounded-xl border border-line bg-base/40 p-4">
          <div className="flex items-center gap-2 text-sm font-medium text-ink">
            <Share2 className="h-4 w-4 text-brand-light" /> Public sharing
          </div>
          {project.publish.status === "none" && (
            <>
              <p className="mt-1 text-xs text-muted">
                Sharing publicly needs approval from our team first, so nothing goes live without a review.
              </p>
              <button
                onClick={() => onPublish("request")}
                disabled={busy}
                className="mt-3 rounded-full border border-line px-4 py-2 text-xs text-ink-soft hover:border-brand/40 disabled:opacity-50"
              >
                Request to publish
              </button>
            </>
          )}
          {project.publish.status === "requested" && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-xs text-amber">
                <Clock className="h-3.5 w-3.5" /> Waiting for approval…
              </p>
              <button onClick={() => onPublish("revoke")} className="text-xs text-muted hover:text-ink">
                Cancel request
              </button>
            </div>
          )}
          {project.publish.status === "approved" && share && (
            <div className="mt-2 space-y-2">
              <p className="flex items-center gap-1.5 text-xs text-teal">
                <ShieldCheck className="h-3.5 w-3.5" /> Approved — anyone with the link can watch.
              </p>
              <div className="flex items-center gap-2">
                <input readOnly value={share} className="min-w-0 flex-1 rounded-lg border border-line bg-base/60 px-3 py-2 text-xs text-ink-soft" />
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(share);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs text-ink-soft hover:border-brand/40"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-teal" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <button onClick={() => onPublish("revoke")} className="text-xs text-muted hover:text-danger">
                Stop sharing
              </button>
            </div>
          )}
          {project.publish.status === "rejected" && (
            <div className="mt-2 text-xs text-danger">
              Not approved{project.publish.note ? `: ${project.publish.note}` : "."}
              <button onClick={() => onPublish("request")} className="ml-2 text-ink-soft underline">
                Ask again
              </button>
            </div>
          )}
        </div>

        {f.history.length > 1 && (
          <div className="text-xs text-faint">
            Earlier builds:{" "}
            {f.history
              .slice(0, -1)
              .reverse()
              .map((h) => (
                <a key={h.version} href={h.url} target="_blank" rel="noreferrer" className="mr-2 text-brand-light hover:text-brand">
                  v{h.version}
                </a>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
