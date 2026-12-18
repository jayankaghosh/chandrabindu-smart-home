import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { energyReport } from "@/lib/energy";

export const dynamic = "force-dynamic";

// Energy through the mains plug: daily units, the billing cycle with an
// estimated bill, and power cuts. `report` is null when no plug measures power.
export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ report: await energyReport() });
}
