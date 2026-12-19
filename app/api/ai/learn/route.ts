import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { callLlm, extractJson, type ChatMessage } from "@/lib/ai";
import { getHouseName, getLlm } from "@/lib/config";
import { applyMemoryUpdate, readCoreMemory, removeCoreItem } from "@/lib/chatMemory";
import { learnMessages, memoryChanges, readLearnReply } from "@/lib/learnText";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Learning mode (superadmin only): teach the assistant facts that go into core
// memory, which every user's chat and voice assistant reads.
// GET -> {items}; POST {messages} -> {reply, items}; DELETE {item} -> {items}.
export async function GET() {
  const denied = guard({ admin: true });
  if (denied) return denied;
  return NextResponse.json({ items: readCoreMemory() });
}

export async function POST(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const llm = getLlm();
  if (!llm) return NextResponse.json({ error: "AI features are off. Turn them on in Settings." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const history: ChatMessage[] = Array.isArray(body?.messages)
    ? body.messages
        .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
        .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }))
    : [];
  if (!history.length) return NextResponse.json({ error: "Say something to teach." }, { status: 400 });
  try {
    // Only the core memory list goes with the request: no device catalog, so a teaching turn stays cheap.
    const before = readCoreMemory();
    const out = await callLlm(llm, learnMessages(getHouseName(), before, history), {
      maxTokens: 500,
      temperature: 0.2,
      jsonObject: true,
      feature: "learn",
    });
    const { reply, add, remove } = readLearnReply(extractJson(out));
    const items = add.length || remove.length
      ? applyMemoryUpdate(getSession()!.username, { add, remove, scope: "core" }, { isAdmin: true })
      : before;
    // Report what really changed, so the screen never trusts the model's "got it".
    const { added, removed } = memoryChanges(before, items);
    if (added.length || removed.length) logAction("CORE_MEMORY", { added: added.length, removed: removed.length, via: "learning chat" });
    return NextResponse.json({ reply, items, added, removed });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  if (typeof body?.item !== "string") return NextResponse.json({ error: "Which item?" }, { status: 400 });
  const items = removeCoreItem(body.item);
  logAction("CORE_MEMORY", { removed: 1, via: "learning list" });
  return NextResponse.json({ items });
}
