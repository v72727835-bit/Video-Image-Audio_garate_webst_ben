import { cn } from "@/lib/cn";

const tone: Record<string, string> = {
  draft: "bg-faint/15 text-muted",
  pending: "bg-faint/15 text-muted",
  rendering: "bg-amber/15 text-amber",
  generating: "bg-amber/15 text-amber",
  assembling: "bg-cyan/15 text-cyan",
  ready: "bg-teal/15 text-teal",
  done: "bg-teal/15 text-teal",
  failed: "bg-danger/15 text-danger",
};

const label: Record<string, string> = {
  draft: "Draft",
  pending: "Not rendered",
  rendering: "Rendering",
  generating: "Generating",
  assembling: "Assembling",
  ready: "Ready",
  done: "Done",
  failed: "Failed",
};

export function StatusChip({ status, className }: { status: string; className?: string }) {
  const live = status === "rendering" || status === "generating" || status === "assembling";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
        tone[status] || tone.draft,
        className
      )}
    >
      {live && <span className="animate-pulse-dot h-1.5 w-1.5 rounded-full bg-current" />}
      {label[status] || status}
    </span>
  );
}

export function QcBadge({ score, passed }: { score: number; passed: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
        passed ? "bg-teal/15 text-teal" : "bg-danger/15 text-danger"
      )}
    >
      QC {score}
    </span>
  );
}
