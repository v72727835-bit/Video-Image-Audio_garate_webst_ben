import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Payment } from "@/models/Payment";
import { getSession } from "@/lib/auth";
import { getPlan } from "@/lib/plans";
import { getRazorpayKeys, verifyRazorpaySignature } from "@/lib/razorpay";
import { applyEntry } from "@/lib/credits";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  try {
    const { orderId, paymentId, signature } = await req.json();
    if (!orderId || !paymentId || !signature) {
      return NextResponse.json({ error: "Missing payment details." }, { status: 400 });
    }

    const { keySecret } = await getRazorpayKeys();
    if (!verifyRazorpaySignature(orderId, paymentId, signature, keySecret)) {
      return NextResponse.json({ error: "Payment verification failed." }, { status: 400 });
    }

    await connectDB();
    const payment = await Payment.findOne({ orderId, user: session.id });
    if (!payment) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    if (payment.status === "paid") {
      return NextResponse.json({ ok: true, already: true });
    }

    const plan = getPlan(payment.plan);
    if (!plan) return NextResponse.json({ error: "Invalid plan." }, { status: 400 });

    const validUntil = new Date(Date.now() + plan.days * 24 * 60 * 60 * 1000);

    const exists = await User.exists({ _id: session.id });
    if (!exists) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    // Credits go through the ledger, keyed by the order so a replayed
    // callback can never grant them twice.
    const grant = await applyEntry({
      userId: session.id,
      type: "purchase",
      credits: plan.credits,
      reason: `${plan.name} plan (order ${orderId})`,
      actor: "razorpay",
      key: `payment:${orderId}`,
    });
    if (!grant.ok) {
      return NextResponse.json({ error: "Could not add credits. Contact support." }, { status: 500 });
    }
    const user = await User.findByIdAndUpdate(
      session.id,
      { $set: { plan: plan.id, planExpiry: validUntil } },
      { new: true }
    );

    payment.status = "paid";
    payment.paymentId = paymentId;
    payment.validUntil = validUntil;
    await payment.save();

    return NextResponse.json({
      ok: true,
      plan: user?.plan,
      credits: user?.credits,
      planExpiry: validUntil.toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Verification failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
