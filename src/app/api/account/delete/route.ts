import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { Asset } from "@/models/Asset";
import { Project } from "@/models/Project";
import { Campaign } from "@/models/Campaign";
import { BrandKit } from "@/models/BrandKit";
import { getSession, clearAuthCookie } from "@/lib/auth";
import { verifyPassword } from "@/lib/auth";
import { listVoiceClones, revokeVoiceClone } from "@/lib/voiceClone";
import { purgeUserStorage, purgeProjectStorage } from "@/lib/storage";
import { logActivity } from "@/lib/activity";

// Permanent account + data deletion (retention / right-to-erasure).
// The credit ledger is append-only and is kept for financial integrity, but it
// is de-linked once the user is gone.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const { password, confirm } = await req.json().catch(() => ({}));
  if (confirm !== "DELETE") return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 });

  await connectDB();
  const user = await User.findById(session.id);
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!password || !(await verifyPassword(password, user.passwordHash))) {
    return NextResponse.json({ error: "Password is incorrect." }, { status: 401 });
  }

  // Revoke voice clones at the provider first.
  for (const c of await listVoiceClones(session.id)) {
    if (c.status === "active") await revokeVoiceClone(session.id, String(c._id)).catch(() => undefined);
  }
  // Remove per-project media, then all the user's records and media.
  const projects = await Project.find({ user: session.id }).select("_id");
  for (const p of projects) purgeProjectStorage(String(p._id));
  purgeUserStorage(session.id);

  await Promise.all([
    Generation.deleteMany({ user: session.id }),
    Asset.deleteMany({ user: session.id }),
    Project.deleteMany({ user: session.id }),
    Campaign.deleteMany({ user: session.id }),
    BrandKit.deleteMany({ user: session.id }),
  ]);
  await logActivity(user.email, "account.delete", user.email, { changes: ["user requested data deletion"] });
  await User.deleteOne({ _id: session.id });
  await clearAuthCookie();
  return NextResponse.json({ ok: true });
}
