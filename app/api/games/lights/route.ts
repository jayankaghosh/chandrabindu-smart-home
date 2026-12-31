import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { lightRooms } from "@/lib/games/hub";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

// The rooms whose lights the host can lend to the games.
export async function GET(req: Request) {
  const denied = homeOnly(req) ?? guard();
  if (denied) return denied;
  return NextResponse.json({ rooms: (await lightRooms()).map((r) => ({ id: r.id, name: r.name, lights: r.bulbs.length })) });
}
