import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { setTariff } from "@/lib/config";
import { getTariff } from "@/lib/energy";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ tariff: getTariff() });
}

const num = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;

// PUT (admin): the tariff the bill estimate uses.
export async function PUT(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const slabs = Array.isArray(b.slabs) ? b.slabs : [];
  const clean = slabs.map((s: { upTo?: unknown; rate?: unknown }, i) => ({
    upTo: i === slabs.length - 1 ? null : num(s?.upTo, 1, 100_000),
    rate: num(s?.rate, 0, 1000),
  }));
  const ascending = clean.every((s, i) => i === 0 || s.upTo === null || (clean[i - 1].upTo ?? 0) < s.upTo);
  const tariff = {
    slabs: clean as { upTo: number | null; rate: number }[],
    fixedPerKw: num(b.fixedPerKw, 0, 10_000),
    sanctionedKw: num(b.sanctionedKw, 0, 1000),
    taxPct: num(b.taxPct, 0, 100),
    cycleDay: num(b.cycleDay, 1, 31),
    freeUnits: num(b.freeUnits, 0, 100_000),
  };
  if (
    !clean.length ||
    clean.some((s, i) => s.rate === null || (i < clean.length - 1 && s.upTo === null)) ||
    !ascending ||
    Object.values(tariff).some((v) => v === null)
  ) {
    return NextResponse.json({ error: "Check the tariff: every rate and limit must be a number, and slab limits must go up." }, { status: 400 });
  }
  setTariff(tariff as Parameters<typeof setTariff>[0]);
  logAction("TARIFF_SET", {});
  return NextResponse.json({ tariff: getTariff() });
}
