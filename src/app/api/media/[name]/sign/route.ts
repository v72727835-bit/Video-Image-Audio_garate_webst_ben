import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { Generation } from "@/models/Generation";
import { signPath } from "@/lib/signed";

// Owner mints a short-lived signed URL for one of their videos (for embeds/sharing).
export async function POST(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { name } = await ctx.params;
  if (!/^[a-f0-9-]{36}\.mp4$/i.test(name)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await connectDB();
  if (!(await Generation.exists({ user: session.id, kind: "video", outputs: `/api/media/${name}` }))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const ttl = Math.min(86400, Math.max(300, Number((await req.json().catch(() => ({}))).ttl) || 3600));
  const token = signPath(`media:${session.id}:${name}`, ttl);
  return NextResponse.json({ url: `/api/media/${name}?u=${session.id}&token=${token}`, expiresInSec: ttl });
}
