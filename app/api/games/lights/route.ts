import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { lightRooms } from "@/lib/games/hub";

export const dynamic = "force-dynamic";

// The rooms whose lights the host can lend to the games.
export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ rooms: (await lightRooms()).map((r) => ({ id: r.id, name: r.name, lights: r.bulbs.length })) });
}
