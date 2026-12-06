import { NextResponse } from "next/server";
import { quickHealth, withTimeout } from "@/lib/health";

// Public liveness probe: a 200 means the app booted and is serving HTTP. The
// auto-deploy healthcheck and uptime monitors rely on this answering fast and
// never hanging, so dependency checks (db/ffmpeg) are bounded and surfaced as
// fields — a transient DB blip must not wedge a deploy. The admin System Health
// page (fullHealth) is where a real DB/ffmpeg outage is reported in detail.
export const dynamic = "force-dynamic";

export async function GET() {
  const h = await withTimeout(quickHealth(), 3500, {
    ok: false,
    db: false,
    dbMs: -1,
    ffmpeg: false,
    time: new Date().toISOString(),
  });
  return NextResponse.json(
    { ok: h.ok, db: h.db, ffmpeg: h.ffmpeg, time: h.time },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
