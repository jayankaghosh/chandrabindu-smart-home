import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { getLlm } from "@/lib/config";
import { fetchOpenRouterKeyUsage, readLlmUsage, resetLlmUsage, summarize } from "@/lib/llmUsage";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// Admin: OpenRouter usage. `app` is what this hub tracked itself; `account` is the
// key's own totals from OpenRouter (every app using the key).
export async function GET() {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const app = summarize(readLlmUsage());
  const llm = getLlm();
  if (llm?.provider !== "openrouter") {
    return NextResponse.json({ app, account: null, accountError: "OpenRouter isn't the active AI provider, or no key is saved." });
  }
  try {
    return NextResponse.json({ app, account: await fetchOpenRouterKeyUsage(llm.apiKey) });
  } catch (err) {
    return NextResponse.json({ app, account: null, accountError: `Couldn't reach OpenRouter (${(err as Error).message}).` });
  }
}

// Admin: reset the hub's own counters (OpenRouter's account figures are untouched).
export async function DELETE() {
  const denied = guard({ admin: true });
  if (denied) return denied;
  resetLlmUsage();
  logAction("AI_USAGE_RESET");
  return NextResponse.json({ ok: true });
}
