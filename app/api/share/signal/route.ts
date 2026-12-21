import { NextResponse } from "next/server";
import { homeOnly } from "@/lib/lanGuard";
import { peerFrom, realIp } from "@/lib/shareApi";
import { sharePresence } from "@/lib/sharePresence";

export const dynamic = "force-dynamic";

// Pass a message to another peer (request, accept, SDP, ICE, control...).
export async function POST(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const peer = peerFrom(req, body ?? {});
  if (peer instanceof NextResponse) return peer;
  if (typeof body.to !== "string" || typeof body.type !== "string") return NextResponse.json({ error: "badSignal" }, { status: 400 });
  const r = sharePresence().signal(peer.peerId, { to: body.to, type: body.type, data: body.data }, realIp(req));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
