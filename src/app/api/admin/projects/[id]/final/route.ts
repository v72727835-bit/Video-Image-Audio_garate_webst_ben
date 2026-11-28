/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "@/lib/db";
import { Project } from "@/models/Project";
import { getAdminSession, can } from "@/lib/adminAuth";
import { projectFile } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

// Lets a moderator watch a video before approving it for public sharing.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!can(session, "content")) return new Response("Forbidden", { status: 403 });
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{24}$/i.test(id)) return new Response("Not found", { status: 404 });
  await connectDB();
  const p: any = await Project.findById(id).select("final").lean();
  if (!p?.final?.file) return new Response("Not found", { status: 404 });
  return serveFile(req, projectFile(id, p.final.file), ".mp4");
}
