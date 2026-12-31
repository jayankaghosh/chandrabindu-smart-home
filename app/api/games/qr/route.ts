import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { joinQr } from "@/lib/games/hub";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

// The code to scan, or to type, to join the picked game.
export async function GET(req: Request) {
  const denied = homeOnly(req) ?? guard();
  if (denied) return denied;
  const q = joinQr();
  return "error" in q ? NextResponse.json({ error: q.error }, { status: q.status }) : NextResponse.json(q);
}
