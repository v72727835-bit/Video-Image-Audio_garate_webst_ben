import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBrandKit, saveBrandKit, serializeBrandKit } from "@/lib/brand";
import { errorResponse } from "@/lib/http";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const kit = await getBrandKit(session.id);
  return NextResponse.json({ kit: await serializeBrandKit(kit) });
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  try {
    const body = await req.json();
    const kit = await saveBrandKit(session.id, body);
    return NextResponse.json({ kit: await serializeBrandKit(kit) });
  } catch (e) {
    return errorResponse(e);
  }
}
