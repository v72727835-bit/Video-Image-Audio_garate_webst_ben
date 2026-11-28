import { NextResponse } from "next/server";
import { quickHealth } from "@/lib/health";

// Public, minimal: safe for an uptime monitor. No secrets, no counts.
export const dynamic = "force-dynamic";

export async function GET() {
  const h = await quickHealth();
  return NextResponse.json(
    { ok: h.ok, db: h.db, ffmpeg: h.ffmpeg, time: h.time },
    { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
