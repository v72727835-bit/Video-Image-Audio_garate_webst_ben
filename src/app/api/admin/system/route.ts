import { NextResponse } from "next/server";
import { getAdminSession, can } from "@/lib/adminAuth";
import { fullHealth } from "@/lib/health";

export async function GET() {
  const session = await getAdminSession();
  if (!can(session, "ops")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await fullHealth());
}
