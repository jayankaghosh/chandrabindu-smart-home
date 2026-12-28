import { NextResponse } from "next/server";
import { getSession, guard, isRoomAccessible } from "@/lib/auth";
import { listRooms } from "@/lib/store";
import { listTvs } from "@/lib/tvs";

export const dynamic = "force-dynamic";

/** The house's TVs. One in a locked room shows once that room is unlocked. */
export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ tvs: listTvs(await listRooms()).filter((t) => !t.roomId || isRoomAccessible(t.roomId)), canSetUp: getSession()?.role === "admin" });
}
