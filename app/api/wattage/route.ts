import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { getEstimates, setManualWattage } from "@/lib/wattage";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// What each control draws: {estimates: {"deviceId::code[::speed]": {watts, source, count}}}.
// source is "manual" (an admin's figure), "learned" or "learning" (too few readings yet).
export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ estimates: getEstimates() });
}

// Admin: set or clear a control's manual wattage. Body: {deviceId, code, level?, watts: number | null}.
export async function PUT(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const deviceId = typeof body?.deviceId === "string" ? body.deviceId : "";
  const code = typeof body?.code === "string" ? body.code : "";
  const level = typeof body?.level === "string" && /^\d+$/.test(body.level) ? body.level : null;
  const watts = body?.watts === null ? null : Number(body?.watts);
  if (!deviceId || !code || deviceId.includes("::") || code.includes("::")) {
    return NextResponse.json({ error: "A device and control are required" }, { status: 400 });
  }
  if (watts !== null && !(Number.isFinite(watts) && watts >= 0 && watts <= 20000)) {
    return NextResponse.json({ error: "Wattage must be between 0 and 20000" }, { status: 400 });
  }
  const key = [deviceId, code, ...(level ? [level] : [])].join("::");
  setManualWattage(key, watts);
  logAction("WATTAGE_SET", { id: deviceId, code, level, watts });
  return NextResponse.json({ ok: true, estimates: getEstimates() });
}
