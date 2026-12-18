import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { energyReport } from "@/lib/energy";

export const dynamic = "force-dynamic";

// Energy through the mains plug: daily units, the billing cycle with an
// estimated bill, and power cuts. `report` is null when no plug measures power.
// ?from=YYYY-MM-DD&to=YYYY-MM-DD adds `report.range`: units and cost between those dates.
export async function GET(req: Request) {
  const denied = guard();
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const from = q.get("from");
  const to = q.get("to");
  const range = from && to && day.test(from) && day.test(to) ? { from, to } : undefined;
  return NextResponse.json({ report: await energyReport(Date.now(), range) });
}
