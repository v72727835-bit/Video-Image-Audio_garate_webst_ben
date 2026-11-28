import { NextResponse } from "next/server";
import { getAdminSession, can } from "@/lib/adminAuth";
import { SETTING_DEFS, getAllSettings, setSetting, type SettingKey } from "@/lib/settings";
import { logActivity, type FieldChange } from "@/lib/activity";

export async function GET() {
  const session = await getAdminSession();
  if (!can(session, "settings")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const values = await getAllSettings();
  return NextResponse.json({
    items: (Object.keys(SETTING_DEFS) as SettingKey[]).map((k) => ({
      key: k,
      label: SETTING_DEFS[k].label,
      desc: SETTING_DEFS[k].desc,
      default: SETTING_DEFS[k].default,
      value: values[k],
    })),
  });
}

// Every control change needs a reason and is written to the audit log (old → new).
export async function PATCH(req: Request) {
  const session = await getAdminSession();
  if (!can(session, "settings")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { values, reason } = await req.json();
    const why = String(reason || "").trim();
    if (why.length < 3) return NextResponse.json({ error: "A reason is required." }, { status: 400 });
    const current = await getAllSettings();
    const changes: FieldChange[] = [];
    for (const [k, raw] of Object.entries(values || {})) {
      if (!(k in SETTING_DEFS)) continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json({ error: `"${SETTING_DEFS[k as SettingKey].label}" must be a non-negative number.` }, { status: 400 });
      }
      if (n !== current[k]) {
        await setSetting(k as SettingKey, n);
        changes.push({ field: k, old: current[k], new: n });
      }
    }
    if (changes.length) await logActivity(session!.email, "settings.update", "platform controls", { changes }, why);
    return NextResponse.json({ ok: true, changes });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 500 });
  }
}
