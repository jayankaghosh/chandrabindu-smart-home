import path from "path";
import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { getRealtimeApiKey, getRealtimeVoiceStatus } from "@/lib/config";
import { isRealtimeVoice } from "@/lib/realtimeModels";
import { getVoiceSample } from "@/lib/voiceSample";

export const dynamic = "force-dynamic";

const DIR = path.join(process.cwd(), "data", "voice-samples");

// A short spoken sample of a Realtime voice for the Settings picker (admin).
// GET ?voice=marin -> audio/wav, spoken once by the saved Realtime model, then cached.
export async function GET(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const voice = new URL(req.url).searchParams.get("voice") ?? "";
  if (!isRealtimeVoice(voice)) return NextResponse.json({ error: "Unknown voice" }, { status: 400 });
  const apiKey = getRealtimeApiKey();
  if (!apiKey) return NextResponse.json({ error: "Save an OpenAI key first to hear voice samples." }, { status: 400 });
  try {
    const audio = await getVoiceSample(voice, apiKey, { dir: DIR, model: getRealtimeVoiceStatus().model });
    return new NextResponse(new Uint8Array(audio), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=86400" },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
