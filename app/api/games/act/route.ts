import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PLAYER_COOKIE, gameRoom } from "@/lib/games/hub";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";
const MOST = 8_000;
const MOST_PHOTO = 400_000;

// A tap on a player's phone. It can only ever reach the game being played.
export async function POST(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  const room = gameRoom();
  const id = room.idOf(cookies().get(PLAYER_COOKIE)?.value);
  if (!id) return NextResponse.json({ error: "Join first" }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? Infinity) > (room.takesPhotos ? MOST_PHOTO : MOST)) return NextResponse.json({ error: "Too much" }, { status: 413 });
  const ask = await req.json().catch(() => null);
  if (ask?.type === "leave") room.leave(id);
  else if (ask) room.act(id, ask);
  return new NextResponse(null, { status: 204 });
}
