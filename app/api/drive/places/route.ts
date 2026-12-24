import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { driveRoot } from "@/lib/drive";
import { mergePlaces } from "@/lib/drivePlaces";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

/** PUT {films, series}: this device's places in, this person's latest from every device out. Open to a paired TV, like likes. */
export async function PUT(req: Request) {
  const denied = guard() ?? homeOnly(req);
  if (denied) return denied;
  if (!driveRoot()) return NextResponse.json({ error: "The drive is turned off" }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the places" }, { status: 400 });
  return NextResponse.json(mergePlaces(getSession()!.username, body));
}
