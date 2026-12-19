import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { switchCost } from "@/lib/wattage";

export const dynamic = "force-dynamic";

// What each switch cost over ?from=<ms>&to=<ms> (default: the last 24 h): on-time x
// learned wattage, by room, plus "other" = the mains plug's units minus the switches.
export async function GET(req: Request) {
  const denied = guard();
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  const now = Date.now();
  const to = Math.min(Number(q.get("to")) || now, now);
  const from = Number(q.get("from")) || to - 24 * 3600_000;
  return NextResponse.json(await switchCost(from, to));
}
