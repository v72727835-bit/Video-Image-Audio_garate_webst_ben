"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cpu, Play } from "lucide-react";
import { navGroups, type NavItem } from "./navItems";
import { useAppSelector } from "@/store/hooks";
import { cn } from "@/lib/cn";

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const user = useAppSelector((s) => s.auth.user);

  const isActive = (item: NavItem) =>
    item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);

  return (
    <div className="flex h-full flex-col gap-4 px-3 py-4">
      {/* Brand */}
      <Link href="/dashboard" className="flex items-center gap-2.5 px-2 pt-1">
        <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-light via-brand to-indigo shadow-[0_6px_20px_-6px_rgba(139,92,246,0.8)]">
          <Play className="h-[18px] w-[18px] fill-white text-white" />
        </span>
        <span className="min-w-0">
          <span className="block font-display text-[15px] font-bold leading-tight tracking-tight text-ink">
            aio<span className="text-brand-light">xo</span>
          </span>
          <span className="block truncate text-[9.5px] leading-tight text-faint">
            Intelligent Brain &amp; Business Platform
          </span>
        </span>
      </Link>

      {/* Nav */}
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
        {navGroups.map((group, gi) => (
          <div key={gi} className={cn(gi > 0 && "mt-2 border-t border-line pt-2")}>
            {group.label && group.label !== "divider" && (
              <p className="px-3 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-faint">{group.label}</p>
            )}
            {group.items.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition-all",
                    active
                      ? "bg-gradient-to-r from-brand/22 to-indigo/5 text-ink"
                      : "text-muted hover:bg-white/[0.04] hover:text-ink"
                  )}
                >
                  {active && (
                    <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-brand-light" />
                  )}
                  <item.icon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0",
                      active ? "text-brand-light" : "text-faint group-hover:text-ink-soft"
                    )}
                  />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.badge && (
                    <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold text-faint">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Master Brain status */}
      <div className="rounded-2xl border border-brand/25 bg-gradient-to-br from-brand/15 to-indigo/5 p-3.5">
        <div className="flex items-center gap-3">
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-indigo text-white">
            <Cpu className="h-5 w-5" />
            <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-elevated bg-teal" />
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              Master Brain
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-teal">
                <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-teal" /> Active
              </span>
            </p>
            <p className="text-[11px] text-muted">26 Logical Roles</p>
          </div>
        </div>
        <p className="mt-2.5 text-[10px] uppercase tracking-wider text-faint">Workflow · QA · Cost · Publish</p>
        <p className="mt-2 text-[11px] text-muted">
          {user ? user.credits.toLocaleString() : "—"} credits ·{" "}
          <Link href="/dashboard/billing" className="font-medium text-brand-light hover:text-brand">
            Top up
          </Link>
        </p>
      </div>
    </div>
  );
}
