import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createVoiceClone, listVoiceClones, serializeClone } from "@/lib/voiceClone";
import { errorResponse } from "@/lib/http";

export const maxDuration = 120;

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const items = (await listVoiceClones(session.id)).map(serializeClone);
  return NextResponse.json({ items });
}

// multipart: name, consent (true), consentByName, files[] (audio)
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const form = await req.formData();
    const files: { bytes: Buffer; filename: string }[] = [];
    for (const f of form.getAll("files")) {
      if (f instanceof Blob) {
        files.push({ bytes: Buffer.from(await f.arrayBuffer()), filename: (f as File).name || "sample.mp3" });
      }
    }
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
    const clone = await createVoiceClone(session.id, {
      name: String(form.get("name") || ""),
      files,
      consent: {
        agreed: form.get("consent") === "true",
        byName: String(form.get("consentByName") || ""),
        ip,
      },
    });
    return NextResponse.json({ clone: serializeClone(clone) });
  } catch (e) {
    return errorResponse(e);
  }
}
