import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { getMains, setMains } from "@/lib/config";
import { getCatalogDevice } from "@/lib/store";
import { isChildLock } from "@/lib/panelLock";
import { isReading, isReadOnly } from "@/lib/powerReadings";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// The mains power plug. PUT (admin) `{deviceId}` chooses an energy-monitoring
// plug, `{deviceId: null}` clears it. Everyone reads it from /api/rooms.
export async function PUT(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;

  let body: { deviceId?: string | null } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (body.deviceId === null) {
    setMains(null);
    logAction("MAINS_SET", { none: true });
    return NextResponse.json({ mains: null });
  }

  const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
  const device = deviceId ? await getCatalogDevice(deviceId) : null;
  if (!device) return NextResponse.json({ error: "Choose a device." }, { status: 400 });
  if (!device.functions.some((f) => isReading(f.code))) {
    return NextResponse.json({ error: "The mains device must report power readings." }, { status: 400 });
  }
  const sw = device.functions.find((f) => f.type === "Boolean" && !isChildLock(f.code) && !isReadOnly(f.code));
  if (!sw) return NextResponse.json({ error: "That device has no on/off switch." }, { status: 400 });

  setMains({ deviceId, code: sw.code });
  logAction("MAINS_SET", { deviceId, code: sw.code, device: device.cloudName });
  return NextResponse.json({ mains: getMains() });
}
