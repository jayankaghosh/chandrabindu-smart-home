import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { gatewayWatchReadings } from "@/lib/gateway";

export const dynamic = "force-dynamic";

// POST while a readings popup is open (every few seconds): the gateway then
// refreshes this device's readings every second instead of every five.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const denied = guard();
  if (denied) return denied;
  await gatewayWatchReadings(params.id).catch(() => undefined);
  return new NextResponse(null, { status: 204 });
}
