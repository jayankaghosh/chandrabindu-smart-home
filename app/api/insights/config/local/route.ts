import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { getAiStatus } from "@/lib/config";
import { localLlmStatus } from "@/lib/ai";

export const dynamic = "force-dynamic";

// Admin: is the saved local model server (Ollama) reachable, and is the saved
// model installed? Only ever checks the URL saved in Settings.
export async function GET() {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const { local } = getAiStatus();
  return NextResponse.json({ ...local, ...(await localLlmStatus(local.baseUrl, local.model)) });
}
