import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { gameRoom } from "@/lib/games/hub";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

// The TV's or desktop's side: pick, start, pause, quit, and so on (Room.host).
export async function POST(req: Request) {
  const denied = homeOnly(req) ?? guard();
  if (denied) return denied;
  const ask = await req.json().catch(() => null);
  if (typeof ask?.do !== "string") return NextResponse.json({ error: "Unknown request" }, { status: 400 });
  const wrong = await gameRoom().host(ask);
  return wrong ? NextResponse.json({ error: wrong }, { status: 409 }) : NextResponse.json({ ok: true });
}
