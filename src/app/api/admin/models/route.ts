/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getAdminSession, can } from "@/lib/adminAuth";
import { listModels } from "@/lib/providers";
import { getKey } from "@/lib/keys";

export async function GET() {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const models: any[] = await listModels();
    const items = [];
    for (const m of models) {
      const keyConfigured = !m.requiresKey || Boolean(await getKey(m.requiresKey));
      const cooling = m.disabledUntil && new Date(m.disabledUntil).getTime() > Date.now();
      items.push({
        key: m.key,
        provider: m.provider,
        name: m.name,
        task: m.task,
        tier: m.tier,
        unit: m.unit,
        creditsPerUnit: m.creditsPerUnit,
        minPlan: m.minPlan,
        priority: m.priority,
        qualityScore: m.qualityScore,
        enabled: m.enabled,
        killReason: m.killReason,
        notes: m.notes,
        requiresKey: m.requiresKey,
        keyConfigured,
        cooling: Boolean(cooling),
        calls: m.calls,
        failures: m.failures,
        failureRate: m.calls ? Math.round((m.failures / m.calls) * 1000) / 10 : 0,
        avgLatencyMs: m.calls ? Math.round(m.totalLatencyMs / m.calls) : 0,
        lastError: m.lastError,
        lastErrorAt: m.lastErrorAt,
        priceUpdatedAt: m.priceUpdatedAt,
        state: !m.enabled ? "killed" : cooling ? "cooling" : !keyConfigured ? "needs_key" : m.provider === "mock" ? "demo" : "live",
      });
    }
    return NextResponse.json({ items });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
