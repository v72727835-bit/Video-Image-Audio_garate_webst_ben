"use client";

import { Loader2, X } from "lucide-react";
import { cn } from "@/lib/cn";

export function PageHead({ title, desc, children }: { title: string; desc?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {desc && <p className="mt-1.5 text-sm text-muted">{desc}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-40 items-center justify-center", className)}>
      <Loader2 className="h-6 w-6 animate-spin text-brand-light" />
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="card px-6 py-14 text-center text-sm text-muted">{children}</div>;
}

export function Kpi({
  label,
  value,
  sub,
  tone = "#8b5cf6",
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-3">
        {icon && (
          <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: `${tone}22`, color: tone }}>
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <p className="text-xs text-muted">{label}</p>
          <p className="font-display text-2xl font-bold text-ink">{value}</p>
        </div>
      </div>
      {sub && <p className="mt-2 text-[11px] text-faint">{sub}</p>}
    </div>
  );
}

const tones: Record<string, string> = {
  green: "bg-teal/15 text-teal",
  amber: "bg-amber/15 text-amber",
  red: "bg-danger/15 text-danger",
  violet: "bg-brand/15 text-brand-light",
  cyan: "bg-cyan/15 text-cyan",
  gray: "bg-faint/15 text-muted",
};

export function Pill({ tone = "gray", children, className }: { tone?: keyof typeof tones; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium", tones[tone], className)}>{children}</span>;
}

export function Modal({ children, onClose, wide }: { children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        className={cn(
          "relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-line bg-elevated p-6 shadow-2xl sm:rounded-2xl",
          wide ? "max-w-2xl" : "max-w-md"
        )}
      >
        <button onClick={onClose} className="absolute right-4 top-4 text-faint hover:text-ink">
          <X className="h-4 w-4" />
        </button>
        {children}
      </div>
    </div>
  );
}

export const inputCls =
  "w-full rounded-xl border border-line bg-base/60 px-3 py-2.5 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand/50 focus:ring-2 focus:ring-brand/15";

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-ink-soft">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </div>
  );
}

export function PrimaryBtn({
  children,
  onClick,
  disabled,
  loading,
  className,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-light to-indigo px-5 py-2.5 text-sm font-medium text-white transition-opacity disabled:opacity-60",
        className
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function GhostBtn({
  children,
  onClick,
  disabled,
  className,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full border border-line px-4 py-2 text-sm text-ink-soft transition-colors hover:border-brand/40 hover:text-ink disabled:opacity-50",
        className
      )}
    >
      {children}
    </button>
  );
}

export const when = (d?: string | null) =>
  d ? new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
