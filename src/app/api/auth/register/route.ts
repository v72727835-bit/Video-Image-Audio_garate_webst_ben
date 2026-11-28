import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { hashPassword, signToken, setAuthCookie } from "@/lib/auth";
import { toUserProfile } from "@/lib/serialize";
import { recordInitial } from "@/lib/credits";
import { getSetting } from "@/lib/settings";

export async function POST(req: Request) {
  try {
    const { name, email, password } = await req.json();
    if (!name || !email || !password) {
      return NextResponse.json({ error: "All fields are required." }, { status: 400 });
    }
    if (String(password).length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    await connectDB();
    if (!(await getSetting("SIGNUPS_ENABLED"))) {
      return NextResponse.json(
        { error: "New sign-ups are temporarily closed." },
        { status: 403 }
      );
    }
    const existing = await User.findOne({ email: String(email).toLowerCase() });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await User.create({
      name,
      email: String(email).toLowerCase(),
      passwordHash,
      credits: 150,
      plan: "free",
    });

    await recordInitial(String(user._id), "grant", 150, `signup:${user._id}`, "Welcome credits");

    const token = signToken({ id: String(user._id), email: user.email });
    await setAuthCookie(token);

    return NextResponse.json({ user: toUserProfile(user) }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Registration failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
