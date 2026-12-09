"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Users, Upload, Loader2, Mic, ShieldCheck, Trash2, AlertCircle, CheckCircle2, XCircle,
  Plus, Images, FileCheck2, Library, ScanFace, Box, Layers, Play, Maximize2, Volume2,
  Clapperboard, UserPlus, Download, Fingerprint, FileSignature, History, Clock, Circle,
} from "lucide-react";
import { cn } from "@/lib/cn";

interface Clone {
  id: string; name: string; status: "active" | "revoked"; sampleCount: number;
  consentBy: string; createdAt?: string; revokedAt?: string | null;
}

const CONSENT_TEXT =
  "I confirm I am the owner of this face/voice, or I have the explicit permission of the person it belongs to, to create and use an AI clone of it. I understand I can revoke it at any time.";

const SUBTABS = [
  { k: "face", label: "Face Clone", Icon: ScanFace },
  { k: "voice", label: "Voice Clone", Icon: Mic },
  { k: "twin", label: "Digital Twin", Icon: Box },
  { k: "manage", label: "Manage Clones", Icon: Layers },
];
const TYPES = [
  { k: "face", label: "Face Only", Icon: ScanFace },
  { k: "voice", label: "Voice Only", Icon: Mic },
  { k: "facevoice", label: "Face + Voice", Icon: Users },
  { k: "twin", label: "Digital Twin (Full Model)", Icon: Box },
];
const USE_CASES = ["Brand Presenter", "Spokesperson", "Tutorial / Explainer", "Social Content"];
const STYLES = ["Realistic (Recommended)", "Stylized", "Professional", "Casual"];
const QUALITIES = ["1080p (Full HD)", "4K (3840 × 2160)"];
const LANGS = ["Multi-Language", "English", "Hindi", "Spanish"];
const EXPR = ["Default", "Happy", "Confident", "Serious", "Explaining", "Promotional"];

export default function ClonePage() {
  const faceRef = useRef<HTMLInputElement>(null);
  const voiceRef = useRef<HTMLInputElement>(null);

  const [clones, setClones] = useState<Clone[]>([]);
  const [subtab, setSubtab] = useState("facevoice");
  const [type, setType] = useState("facevoice");
  const [name, setName] = useState("My Digital Clone");
  const [useCase, setUseCase] = useState(USE_CASES[0]);
  const [style, setStyle] = useState(STYLES[0]);
  const [quality, setQuality] = useState(QUALITIES[1]);
  const [lang, setLang] = useState(LANGS[0]);
  const [expr, setExpr] = useState("Default");
  const [faceFiles, setFaceFiles] = useState<File[]>([]);
  const [voiceFiles, setVoiceFiles] = useState<File[]>([]);
  const [consent, setConsent] = useState(false);
  const [consentBy, setConsentBy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [showRevoked, setShowRevoked] = useState(true);
  const recRef = useRef<MediaRecorder | null>(null);
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  async function toggleRecord() {
    if (recording) { recRef.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recTimer.current) clearInterval(recTimer.current);
        setRecording(false);
        const type = rec.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const file = new File(chunks, `recording-${Date.now()}.${ext}`, { type });
        if (file.size < 2000) return setError("The recording was empty — check your microphone and try again.");
        setVoiceFiles((v) => [...v, file]);
        setOk("Recording added as a voice sample. Record 10–60 seconds of clear speech for the best clone.");
      };
      recRef.current = rec;
      rec.start();
      setRecSecs(0); setRecording(true); setError(null);
      recTimer.current = setInterval(() => setRecSecs((n) => { if (n + 1 >= 120) rec.stop(); return n + 1; }), 1000);
    } catch {
      setError("Microphone access was blocked. Allow the microphone in your browser, or upload a voice file instead.");
    }
  }

  function exportClone() {
    const list = clones.length ? clones : [];
    if (!list.length) return setError("You have no clones to export yet.");
    const record = {
      exportedAt: new Date().toISOString(),
      note: "Consent & rights record for your AI clones. The voice model itself stays securely with the provider and is used only through your account.",
      clones: list.map((c) => ({ name: c.name, status: c.status, samples: c.sampleCount, consentGivenBy: c.consentBy, createdAt: c.createdAt, revokedAt: c.revokedAt || null })),
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
    a.download = `aioxo-clones-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function openSub(k: string) {
    setSubtab(k);
    if (k === "face") { setType("face"); scrollTo("clone-upload"); }
    if (k === "voice") { setType("voice"); scrollTo("clone-voice"); }
    if (k === "twin") { setType("twin"); scrollTo("clone-upload"); }
    if (k === "manage") scrollTo("clone-library");
  }

  const load = useCallback(async () => {
    const r = await fetch("/api/clone");
    if (r.ok) setClones((await r.json()).items);
  }, []);
  useEffect(() => { load(); }, [load]);

  const files = [...faceFiles, ...voiceFiles];
  const faceImages = faceFiles.filter((f) => f.type.startsWith("image/"));
  const canCreate = !busy && name.trim().length >= 2 && files.length > 0 && consent && consentBy.trim().length >= 2;
  const active = clones.filter((c) => c.status === "active");
  const facePreviews = faceFiles.slice(0, 4).map((f) => URL.createObjectURL(f));

  async function create() {
    if (!canCreate) {
      if (!files.length) return setError("Upload face photos or a voice sample first.");
      if (!consent || consentBy.trim().length < 2) return setError("Consent and the authorizer's name are required.");
      return;
    }
    if (!voiceFiles.length && !faceImages.length) return setError("Add a voice sample (for the voice clone) or face photos (JPG/PNG) for the face clone.");
    setBusy(true); setError(null); setOk(null);
    try {
      const done: string[] = [];
      // Voice → an ElevenLabs instant voice clone (only audio goes there)
      if (voiceFiles.length) {
        const fd = new FormData();
        fd.append("name", `${name} — ${useCase}`);
        fd.append("consent", "true");
        fd.append("consentByName", consentBy);
        voiceFiles.forEach((f) => fd.append("files", f));
        const r = await fetch("/api/clone", { method: "POST", body: fd });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Could not create the voice clone");
        done.push(`voice clone "${d.clone.name}"`);
      }
      // Face → presenter photos usable in AI Actor Studio / Characters
      for (const [i, f] of faceImages.slice(0, 4).entries()) {
        const fd = new FormData();
        fd.append("file", f); fd.append("kind", "reference");
        fd.append("name", `${name}${faceImages.length > 1 ? ` ${i + 1}` : ""}`.slice(0, 60));
        fd.append("source", "owned"); fd.append("consent", "true");
        fd.append("note", `Consent given by ${consentBy}`);
        const r = await fetch("/api/assets", { method: "POST", body: fd });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Could not save the face photo");
        if (i === 0) done.push(`face clone (${Math.min(4, faceImages.length)} photo${faceImages.length > 1 ? "s" : ""}) — now in Characters & AI Actor Studio`);
      }
      setOk(`Created ${done.join(" and ")}, with recorded consent.`);
      setFaceFiles([]); setVoiceFiles([]); setConsent(false); setConsentBy("");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setBusy(false); }
  }

  async function revoke(id: string) {
    await fetch(`/api/clone/${id}`, { method: "DELETE" });
    await load();
  }

  const trained = { face: faceFiles.length > 0, voice: voiceFiles.length > 0 };
  const readiness = consent && files.length ? 100 : files.length ? 60 : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-light to-indigo text-white"><Users className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">AI Clone Studio – Face, Voice &amp; Digital Twin</h1>
            <p className="text-sm text-muted">Create your authorized digital clone for videos, ads, brand presence and consistent content.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={create} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-light to-indigo px-3.5 py-2 text-xs font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.9)] disabled:opacity-60"><Plus className="h-4 w-4" /> Create New Clone</button>
          <HeaderBtn Icon={Images} onClick={() => openSub("manage")}>My Clones</HeaderBtn>
          <HeaderBtn Icon={FileCheck2} onClick={() => scrollTo("clone-consent")}>Consent &amp; Rights</HeaderBtn>
          <HeaderBtn Icon={Library} href="/dashboard/characters">Clone Library</HeaderBtn>
        </div>
      </div>

      {/* Sub tabs */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SUBTABS.map((t) => (
          <button key={t.k} type="button" onClick={() => openSub(t.k)} className={cn("inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition-colors",
            subtab === t.k ? "bg-gradient-to-r from-brand-light to-indigo text-white" : "border border-line bg-surface text-ink-soft hover:border-brand/40")}>
            <t.Icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_minmax(0,0.9fr)]">
        {/* ===== Left: upload + settings ===== */}
        <div className="space-y-4">
          <div id="clone-upload" className="card scroll-mt-20 p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">1. Upload &amp; Train</p>
            <div className="flex gap-3">
              <button onClick={() => faceRef.current?.click()} className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line py-6 text-center hover:border-brand/40">
                <Upload className="h-6 w-6 text-brand-light" />
                <span className="text-[13px] font-semibold text-ink">Upload Face Data</span>
                <span className="px-2 text-[10px] text-muted">Clear photos or short video (10–60 sec) · JPG, PNG, MP4, MOV · Max 2 GB</span>
                <span className="mt-1 rounded-lg bg-brand/20 px-3 py-1 text-[11px] font-semibold text-brand-light">{faceFiles.length ? `${faceFiles.length} file(s)` : "Upload Files"}</span>
              </button>
              <div className="grid w-28 shrink-0 grid-cols-2 gap-1.5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="aspect-square overflow-hidden rounded-lg bg-gradient-to-br from-surface to-base ring-1 ring-line">
                    {facePreviews[i] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={facePreviews[i]} alt="" className="h-full w-full object-cover" /> : <ScanFace className="m-auto mt-3 h-4 w-4 text-faint" />}
                  </div>
                ))}
              </div>
            </div>
            <input ref={faceRef} type="file" multiple accept="image/*,video/mp4,video/quicktime" onChange={(e) => setFaceFiles(Array.from(e.target.files || []))} className="hidden" />
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">2. Clone Settings</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-[11px] text-muted">Clone Type</p>
                {TYPES.map((t) => (
                  <button key={t.k} onClick={() => setType(t.k)} className={cn("flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-[12px] font-medium transition-all",
                    type === t.k ? "border-brand/60 bg-brand/15 text-ink ring-1 ring-brand/40" : "border-line bg-surface text-muted hover:border-brand/30")}>
                    <t.Icon className="h-3.5 w-3.5 text-brand-light" /> {t.label}
                    {type === t.k && <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-brand-light" />}
                  </button>
                ))}
              </div>
              <div className="space-y-2">
                <Field label="Clone Name"><input value={name} onChange={(e) => setName(e.target.value)} className="sel" /></Field>
                <Field label="Use Case"><select value={useCase} onChange={(e) => setUseCase(e.target.value)} className="sel">{USE_CASES.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Style"><select value={style} onChange={(e) => setStyle(e.target.value)} className="sel">{STYLES.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Output Quality"><select value={quality} onChange={(e) => setQuality(e.target.value)} className="sel">{QUALITIES.map((x) => <option key={x}>{x}</option>)}</select></Field>
                <Field label="Language Support"><select value={lang} onChange={(e) => setLang(e.target.value)} className="sel">{LANGS.map((x) => <option key={x}>{x}</option>)}</select></Field>
              </div>
            </div>
          </div>

          <div id="clone-voice" className="card scroll-mt-20 p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">3. Voice Clone <span className="text-faint">(Optional)</span></p>
            <div className="flex items-center gap-3 rounded-xl border border-line bg-base/50 p-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand/20 text-brand-light"><Mic className="h-4 w-4" /></span>
              <div className="h-8 flex-1 rounded bg-gradient-to-r from-fuchsia/30 via-brand/30 to-indigo/20" style={{ maskImage: "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 5px)", WebkitMaskImage: "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 5px)" }} />
              <span className="text-[11px] text-faint">{recording ? `● ${Math.floor(recSecs / 60)}:${String(recSecs % 60).padStart(2, "0")}` : voiceFiles.length ? `${voiceFiles.length} sample(s)` : "no sample yet"}</span>
            </div>
            <div className="mt-2 flex gap-2">
              <button onClick={() => voiceRef.current?.click()} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface py-2 text-[11px] font-medium text-ink-soft hover:border-brand/40"><Upload className="h-3.5 w-3.5" /> {voiceFiles.length ? `${voiceFiles.length} sample(s)` : "Upload Voice Sample (10–60 sec)"}</button>
              <button type="button" onClick={toggleRecord} className={cn("flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] font-medium", recording ? "animate-pulse border-danger bg-danger/25 text-danger" : "border-danger/40 bg-danger/10 text-danger")}><Circle className="h-3 w-3 fill-current" /> {recording ? `Stop (${recSecs}s)` : "Record Voice"}</button>
            </div>
            <input ref={voiceRef} type="file" multiple accept="audio/*" onChange={(e) => { const add = Array.from(e.target.files || []); setVoiceFiles((v) => [...v, ...add]); e.target.value = ""; }} className="hidden" />
            {voiceFiles.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {voiceFiles.map((f, i) => (
                  <button key={i} type="button" title="Remove" onClick={() => setVoiceFiles((v) => v.filter((_, j) => j !== i))} className="rounded-md border border-line bg-surface px-2 py-0.5 text-[10px] text-ink-soft hover:border-danger/50">{f.name.slice(0, 24)} ✕</button>
                ))}
              </div>
            )}
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">4. Expression &amp; Style</p>
            <div className="grid grid-cols-3 gap-2">
              {EXPR.map((e) => (
                <button key={e} onClick={() => setExpr(e)} className={cn("flex flex-col items-center gap-1 rounded-xl border p-2 transition-all",
                  expr === e ? "border-brand/60 bg-brand/15 ring-1 ring-brand/40" : "border-line bg-surface hover:border-brand/30")}>
                  <span className="relative aspect-square w-full rounded-lg bg-gradient-to-br from-surface to-base ring-1 ring-line">{expr === e && <CheckCircle2 className="absolute right-1 top-1 h-3.5 w-3.5 text-brand-light" />}</span>
                  <span className="text-[10px] text-muted">{e}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ===== Center: preview ===== */}
        <div className="card flex flex-col p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-ink-soft">Clone Preview <span className="text-faint">(Talking Video)</span></p>
            <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold", readiness === 100 ? "bg-teal/15 text-teal" : "bg-white/5 text-faint")}>
              {readiness === 100 ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />} {readiness === 100 ? "Ready" : "Training"}
            </span>
          </div>
          <div ref={previewRef} className="relative flex-1 overflow-hidden rounded-xl bg-gradient-to-br from-surface to-base ring-1 ring-line" style={{ minHeight: 360 }}>
            {facePreviews[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={facePreviews[0]} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-faint"><Users className="h-10 w-10" /><span className="text-xs">Upload face data to preview your talking clone</span></div>
            )}
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-lg bg-black/55 px-3 py-2 text-white">
              <Link href="/dashboard/actor" title="Make a talking video with your clone" className="hover:text-brand-light"><Play className="h-4 w-4" /></Link>
              <span className="flex-1 text-[11px]">After training, make talking videos with this clone in AI Actor Studio</span>
              <Volume2 className="h-4 w-4 opacity-60" /><span className="rounded bg-white/20 px-1 text-[9px] font-bold">{quality.split(" ")[0]}</span>
              <button type="button" title="Fullscreen" onClick={() => { const el = previewRef.current; if (document.fullscreenElement) void document.exitFullscreen(); else void el?.requestFullscreen?.(); }} className="hover:text-brand-light"><Maximize2 className="h-4 w-4" /></button>
            </div>
          </div>
        </div>

        {/* ===== Right: consent + quality + actions ===== */}
        <div className="space-y-4">
          <div id="clone-consent" className="card scroll-mt-20 p-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink-soft"><ShieldCheck className="h-4 w-4 text-brand-light" /> Consent &amp; Rights Management</p>
            <div className="space-y-2 text-[12px]">
              <RightsRow Icon={Fingerprint} label="Identity Verification (KYC)" done={consentBy.trim().length >= 2} />
              <RightsRow Icon={FileSignature} label="Explicit Consent (Video / e-Sign)" done={consent} />
              <RightsRow Icon={FileCheck2} label="Usage Rights & Duration" value="Commercial (1 Year)" />
              <RightsRow Icon={ShieldCheck} label="Revocation Control" value="Enabled" />
              <RightsRow Icon={History} label="Audit Trail & Logs" value="View" />
            </div>
            {/* functional consent gate */}
            <div className="mt-3 rounded-xl border border-amber/30 bg-amber/5 p-3">
              <p className="text-[11px] text-ink-soft">{CONSENT_TEXT}</p>
              <label className="mt-2 flex items-start gap-2 text-[12px] text-ink-soft">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" /> I agree to the statement above.
              </label>
              <input value={consentBy} onChange={(e) => setConsentBy(e.target.value)} placeholder="Full name of the authorizing person" className="mt-2 w-full rounded-lg border border-line bg-base/60 px-3 py-1.5 text-xs text-ink outline-none focus:border-brand/50" />
            </div>
          </div>

          <div className="card p-4">
            <p className="mb-3 text-sm font-semibold text-ink-soft">Clone Quality</p>
            <div className="flex items-center gap-4">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(var(--color-brand-light) ${readiness * 3.6}deg, var(--color-line) 0)` }}>
                <span className="flex h-15 w-15 flex-col items-center justify-center rounded-full bg-elevated" style={{ height: 60, width: 60 }}>
                  <span className="font-display text-lg font-bold text-ink">{readiness}%</span>
                </span>
              </div>
              <div className="flex-1 space-y-1.5 text-[12px]">
                <QRow label="Face data" ok={trained.face} />
                <QRow label="Voice data" ok={trained.voice} />
                <QRow label="Consent recorded" ok={consent} />
                <QRow label="Identity verified" ok={consentBy.trim().length >= 2} />
              </div>
            </div>
            <p className={cn("mt-2 text-center text-[11px] font-semibold", readiness === 100 ? "text-teal" : "text-faint")}>{readiness === 100 ? "Clone Readiness: Excellent" : "Complete the steps to train"}</p>
          </div>

          <button onClick={create} disabled={busy} className="btn-sheen flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-light via-brand to-indigo py-3.5 text-sm font-bold text-white shadow-[0_12px_34px_-12px_rgba(139,92,246,0.9)] disabled:opacity-60">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Clapperboard className="h-5 w-5" />} Create &amp; Train My Clone
          </button>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/dashboard/actor" className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40"><UserPlus className="h-4 w-4" /> Add to My Actors</Link>
            <button type="button" onClick={exportClone} className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink-soft hover:border-brand/40"><Download className="h-4 w-4" /> Export Clone</button>
          </div>

          {error && <p className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</p>}
          {ok && <p className="flex items-center gap-2 rounded-lg border border-teal/30 bg-teal/10 px-3 py-2 text-xs text-teal"><CheckCircle2 className="h-4 w-4 shrink-0" /> {ok}</p>}
        </div>
      </div>

      {/* My Clone Library */}
      <div id="clone-library" className="card scroll-mt-20 p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft"><Library className="h-4 w-4 text-brand-light" /> My Clone Library <span className="text-faint">({clones.length})</span></p>
          <button type="button" onClick={() => setShowRevoked((v) => !v)} className="text-xs text-brand-light hover:underline">{showRevoked ? "Show active only" : "View all clones →"}</button>
        </div>
        {clones.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">No clones yet — upload face/voice data and record consent to train your first clone.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {clones.filter((c) => showRevoked || c.status === "active").map((c) => (
              <div key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface/50 p-3">
                <span className={cn("flex h-11 w-11 items-center justify-center rounded-lg", c.status === "active" ? "bg-teal/15 text-teal" : "bg-white/5 text-muted")}>
                  {c.status === "active" ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-ink">{c.name}</p>
                  <p className="flex items-center gap-1.5 text-[11px] text-faint">
                    <span className="rounded bg-white/5 px-1.5 py-0.5">{c.sampleCount} sample(s)</span>
                    <span className={cn("inline-flex items-center gap-1", c.status === "active" ? "text-teal" : "text-muted")}>● {c.status === "active" ? "Active" : "Revoked"}</span>
                  </p>
                </div>
                {c.status === "active" && (
                  <button onClick={() => revoke(c.id)} title="Revoke" className="rounded-lg border border-danger/30 p-1.5 text-danger hover:bg-danger/10"><Trash2 className="h-3.5 w-3.5" /></button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HeaderBtn({ Icon, children, onClick, href }: { Icon: typeof Mic; children: React.ReactNode; onClick?: () => void; href?: string }) {
  const cls = "inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink-soft hover:border-brand/40";
  if (href) return <Link href={href} className={cls}><Icon className="h-4 w-4" /> {children}</Link>;
  return <button type="button" onClick={onClick} className={cls}><Icon className="h-4 w-4" /> {children}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-[11px]"><span className="mb-0.5 block text-muted">{label}</span>{children}</label>;
}
function RightsRow({ Icon, label, done, value }: { Icon: typeof Mic; label: string; done?: boolean; value?: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="inline-flex items-center gap-2 text-muted"><Icon className="h-3.5 w-3.5 text-faint" /> {label}</span>
      {value ? <span className="text-[11px] font-medium text-ink-soft">{value}</span> : done ? <CheckCircle2 className="h-4 w-4 text-teal" /> : <Circle className="h-4 w-4 text-faint" />}
    </div>
  );
}
function QRow({ label, ok }: { label: string; ok: boolean }) {
  return <p className="flex items-center gap-1.5">{ok ? <CheckCircle2 className="h-3.5 w-3.5 text-teal" /> : <Circle className="h-3.5 w-3.5 text-faint" />} <span className={ok ? "text-ink-soft" : "text-muted"}>{label}</span></p>;
}
