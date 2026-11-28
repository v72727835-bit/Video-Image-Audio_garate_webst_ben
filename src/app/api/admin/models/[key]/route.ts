import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { ProviderModel } from "@/models/ProviderModel";
import { getAdminSession, can } from "@/lib/adminAuth";
import { logActivity, type FieldChange } from "@/lib/activity";
import { ensureModels } from "@/lib/providers";

// Change a model's price, plan access, priority or kill switch — no deploy
// needed. Every change records who, old → new, when, and a mandatory reason.
export async function PATCH(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { key } = await ctx.params;
    const b = await req.json();
    const reason = String(b.reason || "").trim();
    if (reason.length < 3) {
      return NextResponse.json({ error: "A reason is required for every change." }, { status: 400 });
    }
    await ensureModels();
    await connectDB();
    const m = await ProviderModel.findOne({ key });
    if (!m) return NextResponse.json({ error: "Model not found." }, { status: 404 });

    const changes: FieldChange[] = [];
    const set = (field: string, next: unknown) => {
      const prev = (m as unknown as Record<string, unknown>)[field];
      if (prev !== next) {
        changes.push({ field, old: prev, new: next });
        (m as unknown as Record<string, unknown>)[field] = next;
      }
    };

    if (typeof b.enabled === "boolean") {
      set("enabled", b.enabled);
      set("killReason", b.enabled ? "" : reason);
    }
    if (b.creditsPerUnit !== undefined) {
      const n = Number(b.creditsPerUnit);
      if (!(n >= 0 && n <= 10000)) {
        return NextResponse.json({ error: "Rate must be between 0 and 10000." }, { status: 400 });
      }
      if (n !== m.creditsPerUnit) m.priceUpdatedAt = new Date();
      set("creditsPerUnit", n);
    }
    if (["free", "starter", "premium", "business"].includes(b.minPlan)) set("minPlan", b.minPlan);
    if (b.priority !== undefined && Number.isFinite(Number(b.priority))) set("priority", Number(b.priority));
    if (b.resetBreaker) {
      m.disabledUntil = undefined;
      m.consecutiveFailures = 0;
      changes.push({ field: "circuitBreaker", old: "open", new: "reset" });
    }
    if (!changes.length) return NextResponse.json({ ok: true, unchanged: true });

    await m.save();
    await logActivity(session!.email, "model.update", key, { changes }, reason);
    return NextResponse.json({ ok: true, changes });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 500 });
  }
}
