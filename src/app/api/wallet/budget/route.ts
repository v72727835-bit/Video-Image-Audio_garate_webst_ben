import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { getSession } from "@/lib/auth";

// Set the caller's own monthly spending guardrail (credits/month, 0 = off).
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const budget = Math.max(0, Math.min(1_000_000, Math.round(Number(b.monthlyBudget) || 0)));
  await connectDB();
  await User.updateOne({ _id: session.id }, { $set: { monthlyBudget: budget } });
  return NextResponse.json({ ok: true, monthlyBudget: budget });
}
