import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { SUPERADMIN_USERNAME, listUsers } from "@/lib/config";
import { homeOnly } from "@/lib/lanGuard";
import { realIp } from "@/lib/shareApi";
import { cleanGuestName, guestNameTaken } from "@/lib/shareNames";
import { sharePresence, type ShareDevice } from "@/lib/sharePresence";

export const dynamic = "force-dynamic";

const DEVICES: ShareDevice[] = ["phone", "tablet", "computer"];

// Register a Nearby Share peer. A session names the peer; a guest picks a name that
// can't pass for a household account.
export async function POST(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const role = body?.role;
  if (role !== "send" && role !== "receive") return NextResponse.json({ error: "badRole" }, { status: 400 });
  const device: ShareDevice = DEVICES.includes(body.device) ? body.device : "computer";

  const session = getSession();
  let name: string;
  if (session) {
    name = session.username;
  } else {
    const clean = cleanGuestName(body.name);
    if (!clean) return NextResponse.json({ error: "badName" }, { status: 400 });
    const accounts = [SUPERADMIN_USERNAME, ...listUsers().map((u) => u.username)];
    if (guestNameTaken(clean, accounts)) return NextResponse.json({ error: "nameTaken" }, { status: 409 });
    name = `${clean} (guest)`;
  }

  const r = sharePresence().hello({ role, name, device, guest: !session, ip: realIp(req) });
  if ("error" in r) return NextResponse.json({ error: "busy" }, { status: 429 });
  return NextResponse.json({ ...r, name, guest: !session });
}
