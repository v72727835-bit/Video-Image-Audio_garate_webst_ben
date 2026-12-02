import path from "path";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { Generation } from "@/models/Generation";
import { serveFile } from "@/lib/serveFile";
import { generationMediaFile } from "@/lib/storage";
import { verifyPath } from "@/lib/signed";

export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!/^[a-f0-9-]{36}\.mp4$/i.test(name)) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);

  // Access either via the owner's session, or via a valid short-lived signed URL.
  let ownerId: string | null = null;
  const session = await getSession();
  if (session) {
    ownerId = session.id;
  } else {
    const u = url.searchParams.get("u") || "";
    const token = url.searchParams.get("token") || "";
    if (/^[a-f0-9]{24}$/i.test(u) && verifyPath(`media:${u}:${name}`, token)) ownerId = u;
  }
  if (!ownerId) return new Response("Unauthorized", { status: 401 });

  await connectDB();
  if (!(await Generation.exists({ user: ownerId, kind: "video", outputs: `/api/media/${name}` }))) {
    return new Response("Not found", { status: 404 });
  }
  const full = generationMediaFile(ownerId, name);
  const download = url.searchParams.get("download") === "1";
  return serveFile(req, full, path.extname(name), download ? "aioxo-video.mp4" : undefined);
}
