import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { cancelSchedule } from "@/lib/schedules";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const denied = guard();
  if (denied) return denied;
  if (!cancelSchedule(params.id)) return NextResponse.json({ error: "That schedule has already run or was cancelled" }, { status: 404 });
  logAction("SCHEDULE_CANCEL", { user: getSession()!.username, id: params.id });
  return NextResponse.json({ ok: true });
}
