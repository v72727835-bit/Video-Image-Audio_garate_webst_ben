import { Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export function StudioComingSoon({
  title,
  description,
  Icon = Sparkles,
  bullets = [],
}: {
  title: string;
  description: string;
  Icon?: LucideIcon;
  bullets?: string[];
}) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
        <p className="mt-1.5 text-sm text-muted">{description}</p>
      </div>
      <div className="card relative overflow-hidden px-6 py-14 text-center">
        <div className="absolute inset-0 aurora opacity-50" />
        <div className="relative">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand/30 to-indigo/20 text-brand-light ring-1 ring-brand/30">
            <Icon className="h-7 w-7" />
          </span>
          <h2 className="font-display mt-5 text-xl font-bold text-ink">Being finished in this build</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            This studio is actively under construction and will light up shortly.
          </p>
          {bullets.length > 0 && (
            <ul className="mx-auto mt-5 max-w-md space-y-2 text-left text-sm text-ink-soft">
              {bullets.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" /> {b}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
