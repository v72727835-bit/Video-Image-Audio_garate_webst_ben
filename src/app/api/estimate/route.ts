import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { getSession } from "@/lib/auth";
import { routeModels, estimateCredits, qualityFactor } from "@/lib/providers";
import { errorResponse } from "@/lib/http";

// Cost shown to the user BEFORE they confirm a generation.
export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const url = new URL(req.url);
    const t = url.searchParams.get("task");
    const task = t === "video" || t === "voice" || t === "music" || t === "avatar" ? t : "image";
    const max = task === "voice" ? 3600 : task === "music" ? 600 : task === "avatar" ? 120 : task === "video" ? 3600 : 60;
    const units = Math.max(1, Math.min(max, Number(url.searchParams.get("units")) || (task === "image" ? 4 : 5)));
    const factor = qualityFactor(task, url.searchParams.get("quality") || undefined, {
      nativeAudio: url.searchParams.get("audio") === "1",
    });
    await connectDB();
    const user = await User.findById(session.id).select("plan credits");
    const models = await routeModels({ task, plan: user?.plan || "free", planFallback: task === "voice" || task === "music" });
    return NextResponse.json({
      credits: estimateCredits(models, units * factor),
      model: models[0].name,
      demo: models[0].provider === "mock",
      provider: models[0].provider,
      balance: user?.credits ?? 0,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
