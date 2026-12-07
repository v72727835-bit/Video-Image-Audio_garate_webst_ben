import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getKey } from "@/lib/keys";
import { listVoices, TTS_MODELS, LANGUAGES } from "@/lib/elevenlabs";
import { publicVoices } from "@/lib/audioTools";
import { listVoiceClones, serializeClone } from "@/lib/voiceClone";
import { errorResponse } from "@/lib/http";

// Voices, models and languages for the Voice & Music studio.
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const key = await getKey("ELEVENLABS_API_KEY");
    const clones = (await listVoiceClones(session.id)).map(serializeClone).filter((c) => c.status === "active");
    if (!key) {
      return NextResponse.json({ available: false, voices: [], clones, models: TTS_MODELS, languages: LANGUAGES });
    }
    let voices: Awaited<ReturnType<typeof listVoices>> = [];
    let warning = "";
    try {
      voices = publicVoices(await listVoices(key));
    } catch (e) {
      warning = e instanceof Error ? e.message : "Could not load voices";
    }
    return NextResponse.json({ available: true, voices, clones, models: TTS_MODELS, languages: LANGUAGES, warning });
  } catch (e) {
    return errorResponse(e);
  }
}
