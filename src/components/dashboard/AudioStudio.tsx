"use client";

import { useCallback, useEffect, useState } from "react";
import { Mic, Music2, Loader2, Wand2, AlertCircle, Download, Info } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setCredits } from "@/store/slices/authSlice";
import type { Generation } from "@/store/slices/studioSlice";
import { cn } from "@/lib/cn";

type Mode = "voice" | "music";
const MOODS = ["cinematic", "calm", "upbeat", "dramatic"];
const LENGTHS = [15, 30, 60, 120, 180, 300];
const AUDIO_QUALITIES = ["standard", "high"] as const;
const MAX_PROMPT = 500;
const IDEAS = [
  "Calm lo-fi beat for a travel vlog, soft piano and warm vinyl crackle",
  "Epic cinematic trailer build-up with deep drums and strings",
  "Upbeat corporate background track, light guitar and claps",
];
const MAX_CHARS = 2500;
const narrationSeconds = (t: string) =>
  Math.max(2, Math.ceil(t.trim().split(/\s+/).filter(Boolean).length / 2.5));

export function AudioStudio() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);

  const [mode, setMode] = useState<Mode>("voice");
  const [text, setText] = useState("");
  const [mood, setMood] = useState("cinematic");
  const [prompt, setPrompt] = useState("");
  const [singer, setSinger] = useState("");
  const [genre, setGenre] = useState("");
  const [tone, setTone] = useState("");
  const [songMood, setSongMood] = useState("cinematic");
  const [quality, setQuality] = useState<(typeof AUDIO_QUALITIES)[number]>("high");
  const [seconds, setSeconds] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Generation[]>([]);
  const [quote, setQuote] = useState<{ credits: number; model: string; provider: string } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [clones, setClones] = useState<{ id: string; name: string }[]>([]);
  const [cloneId, setCloneId] = useState("");

  const units = mode === "voice" ? narrationSeconds(text || "x") : seconds;

  const load = useCallback(async () => {
    const r = await fetch("/api/generations?kind=audio");
    if (r.ok) setItems((await r.json()).items);
  }, []);
  useEffect(() => {
    load();
    fetch("/api/clone")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setClones((d.items || []).filter((c: { status: string }) => c.status === "active")))
      .catch(() => undefined);
  }, [load]);

  useEffect(() => {
    let live = true;
    fetch(`/api/estimate?task=${mode}&units=${units}`)
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => {
        if (!live) return;
        setQuote(ok ? d : null);
        setQuoteError(ok ? null : d.error || null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [mode, units, user?.plan]);

  const noVoice = mode === "voice" && quote?.provider === "mock";
  const aiMusic = mode === "music" && !!quote && quote.provider !== "mock";
  const canGo =
    !busy &&
    !!quote &&
    !noVoice &&
    (mode === "voice"
      ? text.trim().length >= 3 && text.length <= MAX_CHARS
      : !aiMusic || prompt.trim().length >= 3);

  async function generate() {
    if (!canGo) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/generate/audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: mode,
          text,
          prompt,
          mood: songMood,
          singer,
          genre,
          tone,
          quality,
          seconds,
          cloneId: cloneId || undefined,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Generation failed");
      dispatch(setCredits(d.credits));
      setItems((p) => [d.generation, ...p]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed");
    } finally {
      setBusy(false);
    }
  }

  const tabBtn = (m: Mode, label: string, Icon: typeof Mic) => (
    <button
      onClick={() => setMode(m)}
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-all",
        mode === m ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "text-muted hover:text-ink-soft"
      )}
    >
      <Icon className="h-4 w-4" /> {label}
    </button>
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Voice &amp; Music</h1>
        <p className="mt-1.5 text-sm text-muted">Narration and text-to-music to finish your story.</p>
      </div>

      <div className="card p-5 sm:p-6">
        <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1">
          {tabBtn("voice", "Voice-over", Mic)}
          {tabBtn("music", "Music", Music2)}
        </div>

        {mode === "voice" ? (
          <div className="mt-5">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              maxLength={MAX_CHARS}
              placeholder="Type or paste the script you want narrated…"
              className="w-full resize-none rounded-xl border border-line bg-base/60 p-4 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
            />
            <p className="mt-1.5 text-right text-xs text-faint">
              {text.length}/{MAX_CHARS} · about {narrationSeconds(text || "x")}s of speech
            </p>
            {clones.length > 0 && (
              <div className="mt-3">
                <label className="mb-1 block text-[11px] uppercase tracking-wide text-faint">Voice</label>
                <select
                  value={cloneId}
                  onChange={(e) => setCloneId(e.target.value)}
                  className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink outline-none focus:border-brand/50"
                >
                  <option value="" className="bg-base">Default voice</option>
                  {clones.map((c) => (
                    <option key={c.id} value={c.id} className="bg-base">My clone · {c.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {aiMusic ? (
              <div>
                <div className="mb-3 grid gap-3 sm:grid-cols-2"><input value={singer} onChange={(e) => setSinger(e.target.value)} placeholder="Singer style (e.g. soft female indie vocal)" className="rounded-lg border border-line bg-base/60 p-3 text-sm text-ink placeholder:text-faint"/><input value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="Genre (e.g. folk, pop, devotional)" className="rounded-lg border border-line bg-base/60 p-3 text-sm text-ink placeholder:text-faint"/><input value={tone} onChange={(e) => setTone(e.target.value)} placeholder="Tone / delivery (e.g. soulful, energetic)" className="rounded-lg border border-line bg-base/60 p-3 text-sm text-ink placeholder:text-faint"/><select value={songMood} onChange={(e) => setSongMood(e.target.value)} className="rounded-lg border border-line bg-base/60 p-3 text-sm text-ink">{MOODS.map((m) => <option key={m} value={m}>{m}</option>)}</select></div>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  maxLength={MAX_PROMPT}
                  placeholder="Describe the music you want — genre, mood, instruments, what it is for…"
                  className="w-full resize-none rounded-xl border border-line bg-base/60 p-4 text-sm text-ink placeholder:text-faint outline-none transition-colors focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {IDEAS.map((i) => (
                    <button
                      key={i}
                      onClick={() => setPrompt(i)}
                      className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted transition-colors hover:border-brand/40 hover:text-ink-soft"
                    >
                      {i.length > 44 ? i.slice(0, 44) + "…" : i}
                    </button>
                  ))}
                </div>
                <p className="mt-2 flex items-start gap-2 text-xs text-muted">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  Describe the vocal qualities you want (for example, “soft female folk vocal”) rather than requesting a real singer’s cloned voice.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-faint">Mood</p>
                  <div className="flex flex-wrap gap-1.5">
                    {MOODS.map((m) => (
                      <Chip key={m} active={mood === m} onClick={() => setMood(m)}>
                        {m}
                      </Chip>
                    ))}
                  </div>
                </div>
                <p className="flex max-w-lg items-start gap-2 text-xs text-muted">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  This plan uses the built-in ambient pad — a simple background bed, not a composed song. Text-to-music needs the
                  ElevenLabs music model (Starter plan or higher).
                </p>
              </div>
            )}
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-faint">Length</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {LENGTHS.map((l) => (
                  <Chip key={l} active={seconds === l} onClick={() => setSeconds(l)}>
                    {l >= 60 ? `${l / 60}m` : `${l}s`}
                  </Chip>
                ))}
                <span className="ml-1 inline-flex items-center gap-1 rounded-lg border border-line bg-base/60 px-2 py-1">
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={seconds}
                    onChange={(e) => setSeconds(Math.max(5, Math.min(300, Number(e.target.value) || 5)))}
                    className="w-14 bg-transparent text-center text-xs text-ink outline-none"
                    aria-label="Custom length in seconds"
                  />
                  <span className="text-[11px] text-faint">sec</span>
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-faint">Any length from 5s to 5min — type a custom value.</p>
            </div>
          </div>
        )}

        <div className="mt-4"><p className="mb-2 text-xs font-medium uppercase tracking-wider text-faint">Audio quality</p><div className="flex gap-1.5">{AUDIO_QUALITIES.map((q) => <Chip key={q} active={quality === q} onClick={() => setQuality(q)}>{q}</Chip>)}</div></div>

        {noVoice && (
          <p className="mt-4 flex items-center gap-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-sm text-amber">
            <AlertCircle className="h-4 w-4 shrink-0" /> Voice-over is not available right now — it needs an ElevenLabs key and a Starter plan or higher.
          </p>
        )}

        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted">
            Cost <span className="font-semibold text-ink-soft">{quote && !noVoice ? `${quote.credits} cr` : "—"}</span>
            {quote && !noVoice && <span className="ml-1.5 text-faint">· {quote.model}</span>}
          </span>
          <button
            onClick={generate}
            disabled={!canGo}
            className="btn-sheen inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-light via-brand to-indigo px-6 text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.9)] transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Generating…
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" /> {mode === "voice" ? "Generate voice-over" : aiMusic ? "Compose music" : "Generate music"}
              </>
            )}
          </button>
        </div>

        {(error || quoteError) && !noVoice && (
          <p className="mt-4 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error || quoteError}
          </p>
        )}
        {user && <p className="mt-3 text-xs text-faint">Balance: {user.credits.toLocaleString()} credits</p>}
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-faint">Your audio</h2>
        {items.length === 0 ? (
          <div className="card px-6 py-10 text-center text-sm text-muted">Nothing yet — generate your first clip above.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {items.map((g) => (
              <div key={g._id} className="card p-4">
                <p className="line-clamp-2 text-sm text-ink-soft">{g.prompt}</p>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <audio controls preload="none" src={g.outputs[0]} className="mt-3 w-full" />
                <div className="mt-3 flex items-center justify-between text-xs text-faint">
                  <span>
                    {g.model} · {g.creditsUsed ?? 0} cr · {new Date(g.createdAt).toLocaleDateString()}
                  </span>
                  <a href={`${g.outputs[0]}?download=1`} download className="inline-flex items-center gap-1 text-brand-light hover:text-brand">
                    <Download className="h-3.5 w-3.5" /> Save
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors",
        active ? "border-brand/50 bg-brand/15 text-brand-light" : "border-line bg-surface text-muted hover:text-ink-soft"
      )}
    >
      {children}
    </button>
  );
}
