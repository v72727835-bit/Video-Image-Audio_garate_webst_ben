import path from "path";
import { getSession } from "@/lib/auth";
import { getOwnedAsset } from "@/lib/assets";
import { assetFile } from "@/lib/storage";
import { serveFile } from "@/lib/serveFile";

// Authenticated serving of an uploaded asset (owner only).
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  try {
    const { id } = await ctx.params;
    const asset = await getOwnedAsset(session.id, id);
    const full = assetFile(session.id, asset.file);
    return serveFile(req, full, path.extname(asset.file).toLowerCase());
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
