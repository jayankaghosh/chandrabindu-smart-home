import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { energyReport, hubDowntime } from "@/lib/energy";

export const dynamic = "force-dynamic";

// Energy through the mains plug: daily units, the billing cycle with an
// estimated bill, and power cuts. `report` is null when no plug measures power.
// ?from=<ms>&to=<ms> (like /api/usage) adds `report.range`: units and cost between those times,
// and `hubDown`: when the hub machine itself was off (shown on the web only).
export async function GET(req: Request) {
  const denied = guard();
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  const now = Date.now();
  const from = Number(q.get("from"));
  const to = Math.min(Number(q.get("to")) || now, now);
  const range = Number.isFinite(from) && from > 0 && from < to ? { from, to } : undefined;
  return NextResponse.json({ report: await energyReport(now, range), hubDown: range ? hubDowntime(range.from, range.to) : null });
}
