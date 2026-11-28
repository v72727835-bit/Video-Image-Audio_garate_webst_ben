import crypto from "crypto";
import { getKey } from "./keys";

export async function getRazorpayKeys() {
  const keyId = await getKey("RAZORPAY_KEY_ID");
  const keySecret = await getKey("RAZORPAY_KEY_SECRET");
  return { keyId, keySecret, configured: Boolean(keyId && keySecret) };
}

export async function createRazorpayOrder(
  amount: number,
  keyId: string,
  keySecret: string,
  receipt: string
) {
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
    },
    body: JSON.stringify({ amount, currency: "INR", receipt, payment_capture: 1 }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.description || "Razorpay order creation failed");
  }
  return data as { id: string; amount: number; currency: string };
}

export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
) {
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
