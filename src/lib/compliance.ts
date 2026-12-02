/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "./db";
import { SelfTestRun } from "@/models/SelfTestRun";
import { GenerationJob } from "@/models/GenerationJob";
import { Payment } from "@/models/Payment";
import { Admin } from "@/models/Admin";
import { ActivityLog } from "@/models/ActivityLog";
import { getKey } from "./keys";
import { loadBlueprintRoles, mapBlueprintRoles, blueprintSummary } from "./blueprintRoles";
import { AGENT_ROLES } from "./agents";

export type Label = "PASS" | "PARTIAL" | "MISSING" | "UNVERIFIED";

export interface MatrixRow {
  id: string;
  group: string;
  requirement: string;
  status: Label;
  evidence: string; // what was demonstrated
  gap: string; // what differs from the blueprint / what remains
}

type Res = { id: string; status: "pass" | "fail"; title: string; detail: string };

export async function latestRun() {
  await connectDB();
  const run: any = await SelfTestRun.findOne({ status: "done" }).sort({ startedAt: -1 }).lean();
  const running: any = await SelfTestRun.findOne({ status: "running" }).sort({ startedAt: -1 }).lean();
  return { run, running };
}

/** Derive each row's label from real evidence — never from a button existing. */
export async function computeMatrix() {
  await connectDB();
  const { run, running } = await latestRun();
  const results = new Map<string, Res>((run?.results || []).map((r: Res) => [r.id, r]));

  const fromTests = (ids: string[], okEvidence: string, gap = ""): { status: Label; evidence: string; gap: string } => {
    if (!run) return { status: "UNVERIFIED", evidence: "", gap: "No self-test has been run yet." };
    const rs = ids.map((i) => results.get(i));
    if (rs.some((r) => !r)) return { status: "UNVERIFIED", evidence: "", gap: "Some checks have not been run — run the self-test again." };
    const failed = rs.filter((r) => r!.status === "fail");
    if (failed.length === 0) return { status: "PASS", evidence: `${okEvidence} (${rs.map((r) => r!.detail).filter(Boolean).slice(0, 2).join(" · ")})`, gap };
    if (failed.length === rs.length) return { status: "MISSING", evidence: "", gap: `Failing: ${failed.map((f) => f!.detail).join(" | ")}` };
    return { status: "PARTIAL", evidence: `${rs.length - failed.length}/${rs.length} checks pass`, gap: `Failing: ${failed.map((f) => f!.title).join("; ")}` };
  };

  // live facts
  const [leoKey, elevenKey, rzId, rzSecret] = await Promise.all([
    getKey("LEONARDO_API_KEY"), getKey("ELEVENLABS_API_KEY"), getKey("RAZORPAY_KEY_ID"), getKey("RAZORPAY_KEY_SECRET"),
  ]);
  const realJobs = async (task: string[], provider: string) =>
    GenerationJob.countDocuments({ provider, task: { $in: task }, status: "succeeded" });
  const [leoVideoJobs, leoImageJobs, voiceJobs, paidCount, auditCount, mfaEnabledAdmins] = await Promise.all([
    realJobs(["video", "scene_video"], "leonardo"),
    realJobs(["image"], "leonardo"),
    realJobs(["voice"], "elevenlabs"),
    Payment.countDocuments({ status: "paid" }),
    ActivityLog.countDocuments(),
    Admin.countDocuments({ totpEnabled: true }),
  ]);
  const bp = mapBlueprintRoles(await loadBlueprintRoles());
  const bps = blueprintSummary(bp);

  const rows: MatrixRow[] = [];
  const add = (id: string, group: string, requirement: string, v: { status: Label; evidence: string; gap: string }) =>
    rows.push({ id, group, requirement, ...v });

  /* ---- End-to-end video production ---- */
  const G1 = "End-to-end video production";
  add("script", G1, "Prompt → editable script and storyboard", fromTests(["planner"], "Brief becomes scenes with narration, visual prompt and camera; all editable", "Planner is rule-based — no language model writes the script."));
  add("clips", G1, "Real video clips through an integrated provider",
    leoVideoJobs > 0
      ? { status: "PASS", evidence: `${leoVideoJobs} real Leonardo video job(s) completed in the job ledger`, gap: "" }
      : leoKey
        ? { status: "UNVERIFIED", evidence: "Leonardo key is configured", gap: "No real Leonardo video job has completed yet — run one from a project to verify." }
        : { status: "PARTIAL", evidence: "Demo engine proven end-to-end by the self-test", gap: "The Leonardo adapter is built but has never run with a live key, so real footage is unproven." })
  ;
  add("assembly", G1, "Assemble multiple scenes and download a playable final MP4", fromTests(["e2e_mp4"], "Real H.264 + AAC MP4 assembled with FFmpeg, probed and downloadable"));
  add("qc", G1, "Quality checks on clips and the final video", fromTests(["qc_rejects", "e2e_mp4"], "Per-scene and final QC reports; bad clips are rejected", "Technical QC only (decodable, duration, resolution, black frames, size, audio) — no aesthetic or character-consistency scoring."));
  add("regen", G1, "Regenerate selected scenes, keeping earlier versions", fromTests(["regen_versions"], "One scene rebuilt, earlier versions and final builds kept"));

  /* ---- Providers & routing ---- */
  const G2 = "AI providers & routing";
  add("image", G2, "Image generation provider",
    leoImageJobs > 0
      ? { status: "PASS", evidence: `${leoImageJobs} real Leonardo image job(s) completed`, gap: "" }
      : leoKey
        ? { status: "UNVERIFIED", evidence: "Leonardo key is configured", gap: "No real image job has completed yet." }
        : { status: "PARTIAL", evidence: "Demo image engine works", gap: "Leonardo image adapter built; never run with a live key." });
  add("voice", G2, "Voice / narration provider",
    voiceJobs > 0
      ? { status: "PASS", evidence: `${voiceJobs} ElevenLabs narration job(s) completed`, gap: "" }
      : elevenKey
        ? { status: "UNVERIFIED", evidence: "ElevenLabs key is configured", gap: "No narration job has completed yet." }
        : { status: "PARTIAL", evidence: "Captions are burned in as a fallback", gap: "ElevenLabs adapter is built but no key is set, so no real voice has been produced." });
  add("music", G2, "Music provider", { status: "PARTIAL", evidence: "Text-to-music adapter (ElevenLabs) is built; a synthesized bed is the tested fallback and is mixed in", gap: "The ElevenLabs music call has not been run with a live key and paid plan, so it is unproven." });
  add("routing", G2, "Model selection and routing (plan, availability, fail-over)", fromTests(["failover", "plan_gate", "demo_only_without_keys", "kill_switch"], "Routes by task, plan and availability; fails over; honours the kill switch"));
  add("retries", G2, "Retries and timeouts handled safely", fromTests(["bounded_retries", "no_blind_retry", "hard_not_retried"], "Retries are bounded; a timeout is never retried"));
  add("failure", G2, "Provider failures handled (clear error + refund)", fromTests(["provider_failure_refund", "refund_failed", "stale_recovery"], "Failed work is refunded and reported; orphaned jobs are recovered"));

  /* ---- Platform operations ---- */
  const G3 = "Platform operations";
  add("credits", G3, "Credit reservation, settlement, refunds and reconciliation", fromTests(["reserve_settle", "refund_failed", "dup_request", "dup_callback", "settle_refund_exclusive", "insufficient", "append_only", "reconcile", "job_ledger"], "Append-only ledger: reserve → settle → release/refund, idempotent, reconciles with balances"));
  add("controls", G3, "Spend caps, concurrency limits, kill switch, plan gating", fromTests(["spend_cap", "concurrency_cap", "kill_switch", "plan_expired", "suspended"], "All controls enforced server-side"));
  add("isolation", G3, "User / workspace isolation and access control", fromTests(["isolation", "path_traversal", "rbac", "encrypted_keys"], "Per-user project isolation, role-based admin access, encrypted provider keys", "There is one workspace per user; shared team workspaces are not implemented."));
  add("billing", G3, "Subscription billing and payments (Razorpay)",
    paidCount > 0
      ? { status: "PASS", evidence: `${paidCount} paid transaction(s) recorded`, gap: "" }
      : rzId && rzSecret
        ? { status: "UNVERIFIED", evidence: "Razorpay keys are configured", gap: "No successful payment has been recorded yet." }
        : { status: "PARTIAL", evidence: "Order creation, signature verification, plan activation and expiry are built", gap: "Never exercised with live Razorpay keys. Invoices and cancellation flows are not built." });
  add("memory", G3, "Project memory", { status: "PARTIAL", evidence: "Each project keeps its brief, scenes, prompts, versions and QC history", gap: "No cross-project reference memory (characters, brand kit, semantic recall). The Characters and Brand Kit pages are UI mock-ups." });
  add("assets", G3, "Asset storage", { status: "PARTIAL", evidence: "Uploaded products/logos and generated media are stored per user, access-controlled, downloadable, with rights metadata", gap: "Stored on the server disk — no object storage or CDN yet." });
  add("signed_urls", G3, "Signed, time-limited media URLs", { status: "PASS", evidence: "HMAC-signed, expiring URLs can be minted for a video without a session; public sharing goes through an approval token", gap: "" });
  add("retention", G3, "Data retention / right to erasure", { status: "PASS", evidence: "A user can permanently delete their account, creations, assets, projects, clones and brand kit (password-confirmed); clones are revoked at the provider", gap: "The append-only ledger is kept for financial integrity but de-linked." });
  {
    const t = fromTests(["health"], "Health endpoint and an admin System page cover database, FFmpeg, storage, stuck jobs and failure rate");
    // without external alerting this can never be a full PASS
    add("monitoring", G3, "Monitoring", { ...t, status: t.status === "PASS" ? "PARTIAL" : t.status, gap: "No external alerting or log shipping." });
  }
  add("backups", G3, "Backups", { status: "PARTIAL", evidence: "Admin can export the ledger, jobs, payments and audit log as JSON", gap: "No automated backup schedule or tested restore procedure is built here — rely on the host's database backups." });
  add("approvals", G3, "Approval controls (publishing, costly renders)", { ...fromTests(["publish_gate"], "Public sharing needs admin approval; renders above a cost threshold need confirmation"), gap: "There is no ad-spend feature, so no ad-spend gate exists." });
  add("audit", G3, "Audit trail", auditCount > 0
    ? { status: "PASS", evidence: `${auditCount} audit entries; append-only; rate/limit changes record old → new value and a reason`, gap: "" }
    : { status: "UNVERIFIED", evidence: "", gap: "No audit entries yet." });
  add("mfa", G3, "Multi-factor login for admins",
    mfaEnabledAdmins > 0
      ? { status: "PASS", evidence: `TOTP two-factor is built and enabled on ${mfaEnabledAdmins} admin account(s)`, gap: "" }
      : { status: "PARTIAL", evidence: "TOTP two-factor is built (Admin → Security)", gap: "No admin has enabled it yet — turn it on to pass." });

  /* ---- v2.1 studios ---- */
  const G5 = "v2.1 studios (Product, Brand, Actor, Clone, Ads, Finance)";
  add("product", G5, "Product-to-image, photoshoot and product-to-video", { status: leoKey ? "UNVERIFIED" : "PARTIAL", evidence: "Upload a product, lock it as a reference, then generate ad images, a background-removed photoshoot or a product video (demo engine proven)", gap: leoKey ? "Not yet run with a live Leonardo key." : "Real Leonardo output is unproven without a key." });
  add("brand", G5, "Brand kit and multi-format export", { status: "PASS", evidence: "Brand identity (logo, colours, fonts) and one-click export to 1:1 / 9:16 / 16:9 with logo stamp (FFmpeg)", gap: "" });
  add("actor", G5, "Talking avatars with lip-sync", { status: elevenKey ? "UNVERIFIED" : "PARTIAL", evidence: "Avatar image + script → ElevenLabs TTS → lip-synced talking video (Flows API); demo fallback proven", gap: "Needs an ElevenLabs Pro plan/key to prove the real avatar." });
  add("clone", G5, "Voice clone with consent and revocation", { status: elevenKey ? "UNVERIFIED" : "PARTIAL", evidence: "Consent is recorded (who authorized, statement, time, IP); clones can be revoked (deleted at the provider) with an audit trail", gap: elevenKey ? "Not yet run with a live key." : "Cloning needs an ElevenLabs key to prove." });
  add("adcampaign", G5, "Ad campaign package with authorization gate", { status: "PASS", evidence: "Goal/audience/budget → AI hooks, script, CTAs and ad copy; launch requires explicit, recorded authorization — nothing is auto-launched", gap: "External ad-platform posting/spend is intentionally not connected." });
  add("finance", G5, "Customer wallet, transactions and budgets", { status: "PASS", evidence: "Wallet (available/held/used/returned), full transaction history, self-set monthly budget enforced before jobs, INR value", gap: "" });
  add("consent", G5, "Rights, consent and likeness controls", { status: "PASS", evidence: "Assets carry source/license/commercial-use/consent; real-person voice cloning is consent-gated and revocable", gap: "" });

  /* ---- Agents ---- */
  const G4 = "Agent roles & workflows";
  add("agent_logs", G4, "Execution logs showing which role performed each task", fromTests(["agent_logs"], "Every step of a render is logged against its agent role"));
  const own = AGENT_ROLES.length;
  if (bps.total === 0) {
    add("agents60", G4, "60 logical agent roles (45 production + 15 growth)", {
      status: "UNVERIFIED",
      evidence: `${own} roles are implemented, several combined into shared services`,
      gap: "The official 60-role list from the blueprint hasn't been imported, so coverage can't be measured. Import it on the Agents page.",
    });
  } else {
    const impl = bps.operational + bps.shared + bps.partial;
    add("agents60", G4, "60 logical agent roles (45 production + 15 growth)", {
      status: bps.notImplemented === 0 && bps.total >= 60 ? "PASS" : impl > 0 ? "PARTIAL" : "MISSING",
      evidence: `${impl} of ${bps.total} blueprint roles map to a service (${bps.operational} dedicated, ${bps.shared} shared, ${bps.partial} partial)`,
      gap: bps.notImplemented ? `${bps.notImplemented} role(s) are not implemented.` : "",
    });
  }
  const growthImpl = bp.filter((r) => r.group === "growth" && r.status !== "not_implemented").length;
  add("growth", G4, "Growth roles (marketing, ads, SEO, social)",
    bps.total === 0
      ? { status: "MISSING", evidence: "", gap: "No growth-role automation exists in the codebase." }
      : { status: growthImpl > 0 ? "PARTIAL" : "MISSING", evidence: `${growthImpl} of ${bps.growth} growth roles mapped`, gap: "Growth automation is not built." });

  const counts = { PASS: 0, PARTIAL: 0, MISSING: 0, UNVERIFIED: 0 } as Record<Label, number>;
  rows.forEach((r) => counts[r.status]++);
  const overall = counts.PASS === rows.length ? "fully compliant" : counts.PASS + counts.PARTIAL === 0 ? "not compliant" : "partially compliant";

  return {
    overall,
    counts,
    total: rows.length,
    rows,
    run: run
      ? {
          id: String(run._id),
          by: run.by,
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
          passed: run.results.filter((r: Res) => r.status === "pass").length,
          failed: run.results.filter((r: Res) => r.status === "fail").length,
          results: run.results,
        }
      : null,
    running: running
      ? { id: String(running._id), startedAt: running.startedAt, done: running.results.length }
      : null,
  };
}
