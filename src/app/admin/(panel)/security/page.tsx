"use client";

import { useEffect, useState } from "react";
import { Lock, Loader2, ShieldCheck, ShieldAlert, Copy, Check } from "lucide-react";
import { PageHead } from "@/components/admin/ui";

export default function SecurityPage() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secret, setSecret] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    const r = await fetch("/api/admin/mfa");
    if (r.ok) setEnabled((await r.json()).enabled);
  }
  useEffect(() => { load(); }, []);

  async function begin() {
    setBusy(true); setError(null);
    const r = await fetch("/api/admin/mfa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "begin" }) });
    const d = await r.json();
    setBusy(false);
    if (r.ok) { setSecret(d.secret); setOtpauth(d.otpauth); }
  }
  async function enable() {
    setBusy(true); setError(null);
    const r = await fetch("/api/admin/mfa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "enable", code }) });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setError(d.error); return; }
    setSecret(""); setOtpauth(""); setCode(""); setEnabled(true);
  }
  async function disable() {
    setBusy(true); setError(null);
    const r = await fetch("/api/admin/mfa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "disable", code }) });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) { setError(d.error); return; }
    setCode(""); setEnabled(false);
  }

  if (enabled === null) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand-light" /></div>;

  return (
    <div className="space-y-6">
      <PageHead title="Security (2FA)" desc="Protect the admin panel with an authenticator-app second factor (TOTP)." />

      <div className="card max-w-xl p-6">
        {enabled ? (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold text-teal"><ShieldCheck className="h-5 w-5" /> Two-factor authentication is ON</p>
            <p className="mt-2 text-sm text-muted">You will be asked for a 6-digit code at login. To turn it off, enter a current code.</p>
            <div className="mt-4 flex gap-2">
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Current code" className="w-40 rounded-lg border border-line bg-base/60 px-3 py-2 text-center tracking-widest text-ink outline-none focus:border-brand/50" />
              <button onClick={disable} disabled={busy || code.length !== 6} className="inline-flex items-center gap-1.5 rounded-lg border border-danger/30 px-4 text-sm text-danger hover:bg-danger/10 disabled:opacity-50">Turn off</button>
            </div>
          </>
        ) : !secret ? (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold text-amber"><ShieldAlert className="h-5 w-5" /> Two-factor authentication is OFF</p>
            <p className="mt-2 text-sm text-muted">Add a second factor with Google Authenticator, Authy or any TOTP app.</p>
            <button onClick={begin} disabled={busy} className="btn-sheen mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-brand-light to-indigo px-5 text-sm font-medium text-white">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />} Set up 2FA
            </button>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-ink">1. Add this key to your authenticator app</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 break-all rounded-lg border border-line bg-base/60 px-3 py-2 text-sm text-ink-soft">{secret}</code>
              <button onClick={() => { navigator.clipboard.writeText(secret); setCopied(true); setTimeout(() => setCopied(false), 1200); }} className="rounded-lg border border-line p-2 text-faint hover:text-ink">
                {copied ? <Check className="h-4 w-4 text-teal" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-2 break-all text-xs text-faint">{otpauth}</p>
            <p className="mt-4 text-sm font-semibold text-ink">2. Enter the 6-digit code it shows</p>
            <div className="mt-2 flex gap-2">
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" className="w-40 rounded-lg border border-line bg-base/60 px-3 py-2 text-center tracking-widest text-ink outline-none focus:border-brand/50" />
              <button onClick={enable} disabled={busy || code.length !== 6} className="btn-sheen inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-brand-light to-indigo px-4 text-sm font-medium text-white disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Enable
              </button>
            </div>
          </>
        )}
        {error && <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      </div>
    </div>
  );
}
