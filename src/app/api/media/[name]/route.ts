import fs from "fs";
import path from "path";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { Generation } from "@/models/Generation";
import { serveFile } from "@/lib/serveFile";
import { generationMediaFile } from "@/lib/storage";

export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  await connectDB();
  const { name } = await ctx.params;
  if (!/^[a-f0-9-]{36}\.mp4$/i.test(name)) return new Response("Not found", { status: 404 });
  if (!(await Generation.exists({ user: session.id, kind: "video", outputs: `/api/media/${name}` }))) return new Response("Not found", { status: 404 });
  const full = generationMediaFile(session.id, name);
  const download = new URL(req.url).searchParams.get("download") === "1";
  return serveFile(req, full, path.extname(name), download ? "aioxo-video.mp4" : undefined);
}
