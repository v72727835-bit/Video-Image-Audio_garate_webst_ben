/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "@/lib/db";
import { Project } from "@/models/Project";
import { projectFile } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

// Public stream of a video — only after an admin approved publishing it.
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!/^[a-f0-9]{32}$/.test(token)) return new Response("Not found", { status: 404 });
  await connectDB();
  const p: any = await Project.findOne({ "publish.token": token, "publish.status": "approved" }).lean();
  if (!p || !p.final?.file) return new Response("Not found", { status: 404 });
  return serveFile(req, projectFile(String(p._id), p.final.file), ".mp4");
}
