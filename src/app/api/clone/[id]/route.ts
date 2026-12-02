import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { revokeVoiceClone, serializeClone } from "@/lib/voiceClone";
import { errorResponse } from "@/lib/http";

// DELETE = revoke the clone (deletes it at the provider, keeps an audit record)
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  try {
    const { id } = await ctx.params;
    const clone = await revokeVoiceClone(session.id, id);
    return NextResponse.json({ clone: serializeClone(clone) });
  } catch (e) {
    return errorResponse(e);
  }
}
