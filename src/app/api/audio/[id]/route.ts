import fs from "fs";
import { connectDB } from "@/lib/db";
import { Generation } from "@/models/Generation";
import { getSession } from "@/lib/auth";
import { audioFile } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

// Authenticated playback / download of a user's own generated audio.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{24}$/i.test(id)) return new Response("Not found", { status: 404 });
  await connectDB();
  const gen = await Generation.findOne({ _id: id, user: session.id, kind: "audio" }).select("prompt");
  if (!gen) return new Response("Not found", { status: 404 });

  for (const ext of [".mp3", ".m4a"]) {
    const full = audioFile(session.id, `${id}${ext}`);
    if (fs.existsSync(full)) {
      const dl = new URL(req.url).searchParams.get("download") === "1";
      return serveFile(req, full, ext, dl ? `aioxo-audio-${id.slice(-6)}${ext}` : undefined);
    }
  }
  return new Response("Not found", { status: 404 });
}
