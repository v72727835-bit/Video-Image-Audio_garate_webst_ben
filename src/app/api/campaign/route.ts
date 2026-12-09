import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Campaign } from "@/models/Campaign";
import { getSession } from "@/lib/auth";
import { generateCreative } from "@/lib/campaignCreative";
import { errorResponse } from "@/lib/http";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  await connectDB();
  const items = await Campaign.find({ user: session.id }).sort({ createdAt: -1 }).limit(50).lean();
  return NextResponse.json({ items: items.map(serialize) });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const b = await req.json();
    await connectDB();
    const creative = generateCreative({
      product: String(b.product || ""),
      category: String(b.category || ""),
      goal: String(b.goal || "sales"),
      audience: b.audience || {},
    });
    const c = await Campaign.create({
      user: session.id,
      name: String(b.name || b.product || "Untitled campaign").slice(0, 120),
      goal: ["sales", "awareness", "leads", "installs", "traffic", "engagement"].includes(b.goal) ? b.goal : "sales",
      product: String(b.product || "").slice(0, 120),
      category: String(b.category || "").slice(0, 80),
      audience: {
        location: String(b.audience?.location || "").slice(0, 80),
        ageMin: Math.max(13, Math.min(99, Number(b.audience?.ageMin) || 18)),
        ageMax: Math.max(13, Math.min(99, Number(b.audience?.ageMax) || 45)),
        gender: ["all", "male", "female"].includes(b.audience?.gender) ? b.audience.gender : "all",
        interests: Array.isArray(b.audience?.interests) ? b.audience.interests.slice(0, 10).map(String) : [],
      },
      budget: {
        daily: Math.max(0, Number(b.budget?.daily) || 0),
        total: Math.max(0, Number(b.budget?.total) || 0),
        days: Math.max(1, Number(b.budget?.days) || 30),
        currency: "INR",
      },
      platforms: Array.isArray(b.platforms) ? b.platforms.slice(0, 8).map(String) : [],
      setup: Object.fromEntries(
        Object.entries((b.setup && typeof b.setup === "object" ? b.setup : {}) as Record<string, unknown>)
          .filter(([k]) => ["adFormat", "ratio", "quality", "cta", "startDate", "bidStrategy", "frequencyCap", "placements", "utm"].includes(k))
          .map(([k, v]) => [k, String(v).slice(0, 200)])
      ),
      creative,
      status: "ready",
    });
    return NextResponse.json({ campaign: serialize(c.toObject()) });
  } catch (e) {
    return errorResponse(e);
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function serialize(c: any) {
  return {
    id: String(c._id),
    name: c.name,
    goal: c.goal,
    product: c.product,
    category: c.category,
    audience: c.audience,
    budget: c.budget,
    platforms: c.platforms,
    creative: { ...c.creative, assetIds: (c.creative?.assetIds || []).map(String) },
    status: c.status,
    launch: c.launch,
    createdAt: c.createdAt?.toISOString?.() || null,
  };
}
export { serialize as serializeCampaign };
