import { NextResponse } from "next/server";
import { getSession, guard, isRoomAccessible } from "@/lib/auth";
import { isAppLocked } from "@/lib/config";
import { logAction } from "@/lib/logger";
import { listRooms } from "@/lib/store";
import { isTvKey, listTvs, pressKey, TvError } from "@/lib/tvs";

export const dynamic = "force-dynamic";

/** POST {key}: presses one key of a TV's remote. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const denied = guard();
  if (denied) return denied;
  if (isAppLocked()) return NextResponse.json({ error: "The app is locked.", locked: true }, { status: 423 });
  const key = (await req.json().catch(() => null))?.key;
  if (!isTvKey(key)) return NextResponse.json({ error: "Unknown key" }, { status: 400 });
  const tv = listTvs(await listRooms()).find((t) => t.id === params.id);
  if (!tv || (tv.roomId && !isRoomAccessible(tv.roomId))) return NextResponse.json({ error: "That TV isn't linked any more." }, { status: 404 });
  try {
    await pressKey(tv, key);
  } catch (e) {
    if (!(e instanceof TvError)) throw e;
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
  if (key === "power") logAction("TV_POWER", { user: getSession()!.username, tv: tv.name });
  return NextResponse.json({ ok: true });
}
