import { NextResponse } from "next/server";
import fs from "fs";
import mongoose from "mongoose";
import { getSession } from "@/lib/auth";
import { Asset } from "@/models/Asset";
import { getOwnedAsset } from "@/lib/assets";
import { getBrandKit } from "@/lib/brand";
import { assetFile } from "@/lib/storage";
import { exportImageFormat } from "@/lib/media";
import { errorResponse } from "@/lib/http";

export const maxDuration = 120;

const FORMATS: Record<string, { w: number; h: number }> = {
  "1:1": { w: 1080, h: 1080 },
  "9:16": { w: 1080, h: 1920 },
  "16:9": { w: 1920, h: 1080 },
  "4:5": { w: 1080, h: 1350 },
};

/** Brand Studio multi-format export: take one asset and render it to the chosen
 *  aspect ratios, optionally stamping the brand logo. Outputs are new assets. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const body = await req.json();
    const source = await getOwnedAsset(session.id, String(body.assetId || ""));
    // Named formats, or a custom size written as "WIDTHxHEIGHT" (256–4096 px).
    const sizeOf = (f: string): { w: number; h: number } | null => {
      if (f in FORMATS) return FORMATS[f];
      const m = /^(\d{3,4})x(\d{3,4})$/.exec(f);
      if (!m) return null;
      const w = Number(m[1]), h = Number(m[2]);
      return w >= 256 && h >= 256 && w <= 4096 && h <= 4096 ? { w, h } : null;
    };
    const formats: string[] = Array.isArray(body.formats)
      ? [...new Set<string>(body.formats.map(String))].filter((f) => sizeOf(f)).slice(0, 10)
      : ["1:1", "9:16", "16:9"];
    if (!formats.length) return NextResponse.json({ error: "Pick at least one format." }, { status: 400 });

    let logoPath = "";
    if (body.applyLogo) {
      const kit = await getBrandKit(session.id);
      if (kit.logoAssetId) {
        const logo = await Asset.findOne({ _id: kit.logoAssetId, user: session.id });
        if (logo) logoPath = assetFile(session.id, logo.file);
      }
    }
    const position = ["br", "bl", "tr", "tl"].includes(body.position) ? body.position : "br";
    const srcPath = assetFile(session.id, source.file);

    const created: { id: string; format: string; url: string }[] = [];
    for (const f of formats) {
      const { w, h } = sizeOf(f)!;
      const id = new mongoose.Types.ObjectId();
      const fname = `${id}.png`;
      const outPath = assetFile(session.id, fname);
      try {
        await exportImageFormat(srcPath, outPath, { width: w, height: h, logo: logoPath || undefined, position });
      } catch (e) {
        fs.rmSync(outPath, { force: true });
        throw e;
      }
      const bytes = fs.statSync(outPath).size;
      await Asset.create({
        _id: id,
        user: session.id,
        kind: "image",
        name: `${source.name || "export"} · ${f}`,
        file: fname,
        ext: "png",
        mime: "image/png",
        width: w,
        height: h,
        bytes,
        rights: source.rights,
      });
      created.push({ id: String(id), format: f, url: `/api/assets/${id}/file` });
    }
    return NextResponse.json({ outputs: created });
  } catch (e) {
    return errorResponse(e);
  }
}
