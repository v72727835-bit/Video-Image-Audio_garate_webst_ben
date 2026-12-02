import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Campaign } from "@/models/Campaign";
import { getSession } from "@/lib/auth";
import { serializeCampaign } from "../route";
import { errorResponse } from "@/lib/http";
import { logActivity } from "@/lib/activity";

async function owned(userId: string, id: string) {
  await connectDB();
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  return Campaign.findOne({ _id: id, user: userId });
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { id } = await ctx.params;
  const c = await owned(session.id, id);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ campaign: serializeCampaign(c.toObject()) });
}

// PATCH action: "authorize-launch" records explicit authorization (no auto-launch)
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  try {
    const { id } = await ctx.params;
    const c = await owned(session.id, id);
    if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const b = await req.json();
    if (b.action === "authorize-launch") {
      if (!b.authorizedBy || String(b.authorizedBy).trim().length < 2) {
        return NextResponse.json({ error: "Type your name to authorize the launch." }, { status: 400 });
      }
      c.launch = { authorized: true, authorizedBy: String(b.authorizedBy).slice(0, 120), note: String(b.note || "").slice(0, 300), at: new Date() };
      c.status = "approved";
      await c.save();
      await logActivity(session.id, "campaign.authorize", String(c._id), { changes: [`authorized launch of "${c.name}"`] });
    } else if (typeof b.name === "string") {
      c.name = b.name.slice(0, 120);
      await c.save();
    }
    return NextResponse.json({ campaign: serializeCampaign(c.toObject()) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { id } = await ctx.params;
  const c = await owned(session.id, id);
  if (c) await Campaign.deleteOne({ _id: c._id });
  return NextResponse.json({ ok: true });
}
