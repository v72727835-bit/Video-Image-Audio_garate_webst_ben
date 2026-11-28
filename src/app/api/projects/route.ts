import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Project } from "@/models/Project";
import { getSession } from "@/lib/auth";
import { recoverProject } from "@/lib/pipeline";
import { createProjectFromBrief } from "@/lib/projects";
import { serializeProject } from "@/lib/projectView";
import { errorResponse } from "@/lib/http";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    await connectDB();
    const docs = await Project.find({ user: session.id }).sort({ updatedAt: -1 }).limit(100);
    for (const d of docs) await recoverProject(d);
    const fresh = await Project.find({ user: session.id }).sort({ updatedAt: -1 }).limit(100);
    return NextResponse.json({
      items: fresh.map((p) => {
        const v = serializeProject(p);
        return {
          id: v.id,
          title: v.title,
          status: v.status,
          aspectRatio: v.aspectRatio,
          scenes: v.scenes.length,
          seconds: v.scenes.reduce((s: number, x: { duration: number }) => s + x.duration, 0),
          done: v.scenes.filter((x: { status: string }) => x.status === "done").length,
          final: v.final ? { url: v.final.url, mock: v.final.mock } : null,
          updatedAt: v.updatedAt,
        };
      }),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const b = await req.json();
    const brief = String(b.brief || "").trim();
    if (brief.length < 10) {
      return NextResponse.json(
        { error: "Describe your video in a sentence or two (at least 10 characters)." },
        { status: 400 }
      );
    }
    if (brief.length > 2000) {
      return NextResponse.json({ error: "Please keep the brief under 2000 characters." }, { status: 400 });
    }
    const project = await createProjectFromBrief(session.id, { ...b, brief });
    return NextResponse.json({ project: serializeProject(project) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
