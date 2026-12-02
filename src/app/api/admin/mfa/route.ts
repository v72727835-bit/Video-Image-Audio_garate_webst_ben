import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Admin } from "@/models/Admin";
import { getAdminSession } from "@/lib/adminAuth";
import { generateSecret, otpauthUri, verifyTotp } from "@/lib/totp";
import { logActivity } from "@/lib/activity";

// GET: current MFA status
export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  await connectDB();
  const admin = await Admin.findOne({ email: session.email }).select("totpEnabled");
  return NextResponse.json({ enabled: Boolean(admin?.totpEnabled) });
}

// POST action: "begin" -> new secret + otpauth URI; "enable" {code}; "disable" {code}
export async function POST(req: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  await connectDB();
  const admin = await Admin.findOne({ email: session.email });
  if (!admin) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { action, code } = await req.json();

  if (action === "begin") {
    const secret = generateSecret();
    admin.totpPending = secret;
    await admin.save();
    return NextResponse.json({ secret, otpauth: otpauthUri(secret, admin.email) });
  }
  if (action === "enable") {
    if (!admin.totpPending || !verifyTotp(admin.totpPending, String(code || ""))) {
      return NextResponse.json({ error: "That code is not valid. Try again." }, { status: 400 });
    }
    admin.totpSecret = admin.totpPending;
    admin.totpPending = "";
    admin.totpEnabled = true;
    await admin.save();
    await logActivity(admin.email, "admin.mfa.enable", admin.email);
    return NextResponse.json({ enabled: true });
  }
  if (action === "disable") {
    if (admin.totpEnabled && !verifyTotp(admin.totpSecret, String(code || ""))) {
      return NextResponse.json({ error: "Enter a valid code to turn MFA off." }, { status: 400 });
    }
    admin.totpEnabled = false;
    admin.totpSecret = "";
    admin.totpPending = "";
    await admin.save();
    await logActivity(admin.email, "admin.mfa.disable", admin.email);
    return NextResponse.json({ enabled: false });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
