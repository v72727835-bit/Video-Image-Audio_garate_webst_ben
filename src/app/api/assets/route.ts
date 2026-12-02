import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAsset, listAssets, serializeAsset } from "@/lib/assets";
import { errorResponse } from "@/lib/http";

export const maxDuration = 60;

// GET /api/assets?kind=product  -> the caller's uploaded assets
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const kind = new URL(req.url).searchParams.get("kind") || undefined;
  const items = (await listAssets(session.id, kind)).map(serializeAsset);
  return NextResponse.json({ items });
}

// POST /api/assets  (multipart/form-data: file, kind, name, rights fields)
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const asset = await createAsset(session.id, bytes, {
      kind: String(form.get("kind") || "image"),
      name: String(form.get("name") || ""),
      rights: {
        source: String(form.get("source") || "owned"),
        license: String(form.get("license") || ""),
        commercialUse: form.get("commercialUse") !== "false",
        consent: form.get("consent") === "true",
        territory: String(form.get("territory") || ""),
        note: String(form.get("note") || ""),
      },
    });
    return NextResponse.json({ asset: serializeAsset(asset) });
  } catch (e) {
    return errorResponse(e);
  }
}
