import path from "path";
import { getOwnedProject } from "@/lib/projectView";
import { projectFile } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";
import { errorResponse } from "@/lib/http";

// Authenticated download / playback of a project's clips and final video.
export async function GET(req: Request, ctx: { params: Promise<{ id: string; name: string }> }) {
  try {
    const { id, name } = await ctx.params;
    const project = await getOwnedProject(id, true); // 404 unless it is the caller's
    const ext = path.extname(name).toLowerCase();
    if (ext !== ".mp4" && ext !== ".srt") return new Response("Not found", { status: 404 });
    const full = projectFile(id, name);
    const dl = new URL(req.url).searchParams.get("download") === "1";
    const base = String(project.title || "video").replace(/[^\w\- ]+/g, "").trim() || "video";
    return serveFile(req, full, ext, dl ? `${base}${ext}` : undefined);
  } catch (e) {
    return errorResponse(e);
  }
}
