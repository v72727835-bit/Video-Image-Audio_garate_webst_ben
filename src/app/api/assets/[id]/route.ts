import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { Asset } from "@/models/Asset";
import { getOwnedAsset, deleteAsset, serializeAsset } from "@/lib/assets";
import { errorResponse } from "@/lib/http";

// PATCH: update rights metadata or name
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  try {
    const { id } = await ctx.params;
    const asset = await getOwnedAsset(session.id, id);
    const b = await req.json();
    const set: Record<string, unknown> = {};
    if (typeof b.name === "string") set.name = b.name.slice(0, 120);
    if (b.rights && typeof b.rights === "object") {
      for (const k of ["source", "license", "commercialUse", "consent", "territory", "note"]) {
        if (k in b.rights) set[`rights.${k}`] = b.rights[k];
      }
    }
    await Asset.updateOne({ _id: asset._id }, { $set: set });
    const fresh = await getOwnedAsset(session.id, id);
    return NextResponse.json({ asset: serializeAsset(fresh) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  try {
    const { id } = await ctx.params;
    await deleteAsset(session.id, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
