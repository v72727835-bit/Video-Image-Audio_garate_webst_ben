import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { planProject, planFromScript, buildScript, type Tone } from "@/lib/planner";

/** Preview the script + storyboard for a brief (or a pasted script) without
 *  saving anything or spending credits. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const brief = String(b.brief || "").trim().slice(0, 2000);
  const script = String(b.script || "").trim().slice(0, 20000);
  if (brief.length < 10 && script.length < 10) {
    return NextResponse.json({ error: "Write a longer prompt or script first (at least 10 characters)." }, { status: 400 });
  }
  const tone: Tone = (["cinematic", "calm", "upbeat", "dramatic"] as const).includes(b.tone) ? b.tone : "cinematic";
  const plan = script.length >= 10
    ? planFromScript(script, { tone, sceneSeconds: b.sceneSeconds })
    : planProject(brief, { tone, sceneCount: b.sceneCount, sceneSeconds: b.sceneSeconds });
  return NextResponse.json({ ...plan, script: buildScript(plan.scenes) });
}
