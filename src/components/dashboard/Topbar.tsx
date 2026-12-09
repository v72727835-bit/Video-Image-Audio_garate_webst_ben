"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Menu, LogOut, User as UserIcon, ChevronDown, Search, Bell, HelpCircle, Film, ImageIcon, AudioLines, Loader2, AlertCircle, CheckCircle2, BookOpen, CreditCard, Mail } from "lucide-react";
import { navGroups } from "./navItems";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { logoutUser } from "@/store/slices/authSlice";

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<"none" | "bell" | "help">("none");
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [projects, setProjects] = useState<{ id: string; title: string; status: string; updatedAt?: string }[]>([]);
  const [gens, setGens] = useState<{ _id: string; kind: string; prompt: string; status: string; createdAt: string }[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [lastSeen, setLastSeen] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const loadFeed = useCallback(async () => {
    setLoadingFeed(true);
    const [p, g] = await Promise.all([
      fetch("/api/projects").then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] })),
      fetch("/api/generations").then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] })),
    ]);
    setProjects(p.items || []);
    setGens((g.items || []).slice(0, 15));
    setLoadingFeed(false);
  }, []);

  useEffect(() => {
    try { setLastSeen(Number(localStorage.getItem("aioxo_notif_seen") || 0)); } catch { /* storage blocked */ }
    void loadFeed();
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); searchRef.current?.focus(); setSearchOpen(true); }
      if (e.key === "Escape") { setPanel("none"); setSearchOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loadFeed]);

  const feed = [
    ...gens.map((g) => ({ key: g._id, kind: g.kind, title: g.prompt || g.kind, status: g.status, at: g.createdAt, href: "/dashboard/gallery" })),
    ...projects.slice(0, 10).map((p) => ({ key: p.id, kind: "project", title: p.title, status: p.status, at: p.updatedAt || "", href: `/dashboard/projects/${p.id}` })),
  ].sort((a, b) => (b.at || "").localeCompare(a.at || "")).slice(0, 15);
  const unread = feed.filter((f) => f.at && new Date(f.at).getTime() > lastSeen).length;

  function openBell() {
    const next = panel === "bell" ? "none" : "bell";
    setPanel(next);
    if (next === "bell") {
      void loadFeed();
      const now = Date.now();
      setTimeout(() => { setLastSeen(now); try { localStorage.setItem("aioxo_notif_seen", String(now)); } catch { /* ignore */ } }, 1500);
    }
  }

  const tools = navGroups.flatMap((g) => g.items).filter((i) => !i.external);
  const needle = q.trim().toLowerCase();
  const results = needle
    ? [
        ...tools.filter((t) => t.label.toLowerCase().includes(needle)).map((t) => ({ label: t.label, sub: "Tool", href: t.href })),
        ...projects.filter((p) => p.title.toLowerCase().includes(needle)).slice(0, 6).map((p) => ({ label: p.title, sub: `Project · ${p.status}`, href: `/dashboard/projects/${p.id}` })),
        ...gens.filter((g) => (g.prompt || "").toLowerCase().includes(needle)).slice(0, 5).map((g) => ({ label: g.prompt.slice(0, 70), sub: `My Creations · ${g.kind}`, href: "/dashboard/gallery" })),
      ].slice(0, 12)
    : tools.slice(0, 8).map((t) => ({ label: t.label, sub: "Tool", href: t.href }));

  function go(href: string) {
    setSearchOpen(false); setQ(""); searchRef.current?.blur();
    router.push(href);
  }

  async function handleLogout() {
    await dispatch(logoutUser());
    router.push("/login");
    router.refresh();
  }

  const initials = (user?.name || "U")
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const plan = user?.plan ? user.plan.charAt(0).toUpperCase() + user.plan.slice(1) : "Free";

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-base/80 px-4 backdrop-blur-xl sm:px-6">
      <button onClick={onMenu} className="rounded-lg p-2 text-ink-soft hover:bg-white/5 lg:hidden" aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </button>

      {/* Search (centered, wide) */}
      <div className="relative mx-auto hidden w-full max-w-xl sm:block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
        <input
          ref={searchRef}
          value={q}
          onChange={(e) => { setQ(e.target.value); setSearchOpen(true); }}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
          onKeyDown={(e) => { if (e.key === "Enter" && results[0]) go(results[0].href); }}
          placeholder="Search projects, assets, or tools…"
          className="h-10 w-full rounded-xl border border-line bg-surface/60 pl-10 pr-16 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
        />
        <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border border-line bg-base px-1.5 py-0.5 text-[10px] text-faint">⌘K</kbd>
        {searchOpen && (
          <div className="absolute left-0 right-0 top-12 z-40 max-h-96 overflow-y-auto rounded-2xl border border-line bg-elevated p-1.5 shadow-2xl">
            {results.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-muted">Nothing found for “{q}”.</p>
            ) : results.map((r, i) => (
              <button key={i} type="button" onMouseDown={(e) => { e.preventDefault(); go(r.href); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm text-ink-soft hover:bg-white/5">
                <span className="truncate">{r.label}</span><span className="shrink-0 text-[10px] text-faint">{r.sub}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 sm:hidden" />

      <div className="flex items-center gap-2">
        {/* Credits pill */}
        <Link
          href="/dashboard/billing"
          className="hidden items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-3 pr-1.5 text-sm transition-colors hover:border-brand/40 md:flex"
        >
          <span className="h-4 w-4 rounded-md bg-gradient-to-br from-brand-light to-indigo" />
          <span className="font-semibold text-ink">{user ? user.credits.toLocaleString() : "—"}</span>
          <span className="text-xs text-muted">Credits</span>
          <span className="rounded-full bg-gradient-to-r from-brand-light to-indigo px-2.5 py-1 text-xs font-semibold text-white">Top Up</span>
        </Link>

        <div className="relative">
          <button type="button" onClick={openBell} className="relative rounded-xl border border-line bg-surface p-2.5 text-ink-soft transition-colors hover:border-brand/40" aria-label="Notifications">
            <Bell className="h-4 w-4" />
            {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-pink ring-2 ring-base" />}
          </button>
          {panel === "bell" && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setPanel("none")} />
              <div className="absolute right-0 z-20 mt-2 w-80 overflow-hidden rounded-2xl border border-line bg-elevated shadow-2xl">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <p className="text-sm font-semibold text-ink">Activity</p>
                  {loadingFeed && <Loader2 className="h-3.5 w-3.5 animate-spin text-faint" />}
                </div>
                <div className="max-h-96 overflow-y-auto p-1.5">
                  {feed.length === 0 ? (
                    <p className="px-3 py-6 text-center text-xs text-muted">No activity yet. Your generations and renders will show up here.</p>
                  ) : feed.map((f) => {
                    const Icon = f.kind === "image" ? ImageIcon : f.kind === "audio" ? AudioLines : Film;
                    const bad = f.status === "failed";
                    const live = f.status === "rendering" || f.status === "assembling" || f.status === "processing";
                    return (
                      <Link key={f.key} href={f.href} onClick={() => setPanel("none")} className="flex items-start gap-2.5 rounded-lg px-3 py-2 hover:bg-white/5">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs text-ink-soft">{f.title}</span>
                          <span className="block text-[10px] text-faint">{f.kind === "project" ? "Video project" : f.kind} · {f.at ? new Date(f.at).toLocaleString() : ""}</span>
                        </span>
                        {bad ? <AlertCircle className="h-3.5 w-3.5 shrink-0 text-danger" /> : live ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-light" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />}
                      </Link>
                    );
                  })}
                </div>
                <Link href="/dashboard/gallery" onClick={() => setPanel("none")} className="block border-t border-line px-4 py-2.5 text-center text-xs font-medium text-brand-light hover:bg-white/5">View all creations</Link>
              </div>
            </>
          )}
        </div>
        <div className="relative hidden sm:block">
          <button type="button" onClick={() => setPanel(panel === "help" ? "none" : "help")} className="rounded-xl border border-line bg-surface p-2.5 text-ink-soft transition-colors hover:border-brand/40" aria-label="Help">
            <HelpCircle className="h-4 w-4" />
          </button>
          {panel === "help" && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setPanel("none")} />
              <div className="absolute right-0 z-20 mt-2 w-80 overflow-hidden rounded-2xl border border-line bg-elevated p-4 shadow-2xl">
                <p className="mb-2 text-sm font-semibold text-ink">Help &amp; quick tips</p>
                <ul className="space-y-2 text-xs text-muted">
                  <li><b className="text-ink-soft">Videos:</b> AI Video Studio plans scenes from your prompt; you can edit every scene before rendering. Text to Video makes a single 4–15s clip.</li>
                  <li><b className="text-ink-soft">Credits:</b> you see the cost before you confirm. Failed generations are refunded automatically.</li>
                  <li><b className="text-ink-soft">Long jobs:</b> keep working — results appear in My Creations and in this bell menu.</li>
                  <li><b className="text-ink-soft">Shortcut:</b> press Ctrl/⌘ + K to search tools and projects.</li>
                </ul>
                <div className="mt-3 space-y-1 border-t border-line pt-3">
                  <Link href="/dashboard" onClick={() => setPanel("none")} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-ink-soft hover:bg-white/5"><BookOpen className="h-3.5 w-3.5" /> Getting started (Home)</Link>
                  <Link href="/dashboard/billing" onClick={() => setPanel("none")} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-ink-soft hover:bg-white/5"><CreditCard className="h-3.5 w-3.5" /> Plans, credits &amp; billing</Link>
                  <Link href="/dashboard/settings" onClick={() => setPanel("none")} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-ink-soft hover:bg-white/5"><Mail className="h-3.5 w-3.5" /> Account &amp; support settings</Link>
                </div>
              </div>
            </>
          )}
        </div>

        {/* User */}
        <div className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-2 transition-colors hover:border-brand/40"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-light to-indigo text-xs font-bold text-white">
              {initials}
            </span>
            <span className="hidden min-w-0 text-left lg:block">
              <span className="block max-w-[120px] truncate text-xs font-semibold text-ink">{user?.name}</span>
              <span className="block text-[10px] text-muted">{plan} Plan</span>
            </span>
            <ChevronDown className="h-4 w-4 text-muted" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-2xl border border-line bg-elevated shadow-2xl">
                <div className="border-b border-line p-4">
                  <p className="truncate text-sm font-semibold text-ink">{user?.name}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                </div>
                <div className="p-1.5">
                  <Link href="/dashboard/settings" onClick={() => setMenuOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-white/5">
                    <UserIcon className="h-4 w-4" /> Profile &amp; settings
                  </Link>
                  <button onClick={handleLogout} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10">
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
