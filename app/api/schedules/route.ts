import { NextResponse } from "next/server";
import { getSession, guard, isRoomAccessible } from "@/lib/auth";
import { getModel } from "@/lib/store";
import { validateSchedule } from "@/lib/scheduleRules";
import { addSchedule, listSchedules } from "@/lib/schedules";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ schedules: listSchedules() });
}

export async function POST(req: Request) {
  const denied = guard();
  if (denied) return denied;
  const user = getSession()!.username;
  try {
    const body = await req.json().catch(() => ({}));
    const { rooms } = await getModel();
    const { roomId, ...valid } = validateSchedule(rooms, body ?? {}, Date.now());
    // Same rule as sending a command: a locked room must be unlocked first.
    if (!isRoomAccessible(roomId)) {
      return NextResponse.json({ error: "This room is locked. Unlock it to schedule its switches.", locked: true }, { status: 423 });
    }
    const schedule = addSchedule({ ...valid, createdBy: user });
    logAction("SCHEDULE_CREATE", { user, id: schedule.id, deviceId: schedule.deviceId, code: schedule.code, value: schedule.value, runAt: new Date(schedule.runAt).toISOString() });
    return NextResponse.json({ schedule });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
