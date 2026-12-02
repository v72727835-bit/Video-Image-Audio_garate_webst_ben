import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { walletSummary, walletTransactions } from "@/lib/wallet";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const [summary, transactions] = await Promise.all([
    walletSummary(session.id),
    walletTransactions(session.id),
  ]);
  return NextResponse.json({ summary, transactions });
}
