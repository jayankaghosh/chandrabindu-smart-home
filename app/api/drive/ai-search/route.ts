import { NextResponse } from "next/server";
import { callLlm } from "@/lib/ai";
import { guard } from "@/lib/auth";
import { getLlm } from "@/lib/config";
import { driveRoot } from "@/lib/drive";
import { aiSearch, asking, MAX_QUERY } from "@/lib/driveAiSearch";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";
export const maxDuration = 200;

const no = (error: string, status: number) => NextResponse.json({ error }, { status });

/** POST {q} -> {ids, words}. Not requireDrive: a paired TV may not change the drive, but it may search it. */
export async function POST(req: Request) {
  const denied = guard() ?? homeOnly(req);
  if (denied) return denied;
  const root = driveRoot();
  if (!root) return no("The drive is turned off", 404);
  const q = (await req.json().catch(() => null))?.q;
  if (typeof q !== "string" || !q.trim() || q.length > MAX_QUERY) return no("Type something to search for", 400);
  const llm = getLlm();
  if (!llm) return no("Turn on AI features in Settings first", 503);
  if (asking() >= 3) return no("Other searches are still running. Try again in a moment", 429);
  try {
    return NextResponse.json(await aiSearch(root, q, (m) => callLlm(llm, m, { maxTokens: 6000, temperature: 0, jsonObject: true, feature: "drive" })));
  } catch (e) {
    console.error("[drive] AI search failed:", (e as Error).message);
    return no("The AI couldn't answer. Try again", 502);
  }
}
