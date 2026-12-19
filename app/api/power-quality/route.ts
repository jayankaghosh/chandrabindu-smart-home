import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { getPowerQuality, setPowerQuality } from "@/lib/config";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// Mains voltage alert thresholds. Admin-only.
export async function GET() {
  const denied = guard({ admin: true });
  if (denied) return denied;
  return NextResponse.json(getPowerQuality());
}

const LIMITS = { lowV: [150, 229], highV: [231, 300], minSec: [1, 600], sagV: [5, 100] } as const;

export async function PUT(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const pq = { lowV: 0, highV: 0, minSec: 0, sagV: 0 };
  for (const [k, [min, max]] of Object.entries(LIMITS) as [keyof typeof pq, readonly [number, number]][]) {
    const v = Number(body[k]);
    if (!Number.isFinite(v) || v < min || v > max) {
      return NextResponse.json({ error: `${k} must be between ${min} and ${max}` }, { status: 400 });
    }
    pq[k] = Math.round(v);
  }
  setPowerQuality(pq);
  logAction("POWER_QUALITY_CONFIG", pq);
  return NextResponse.json(pq);
}
