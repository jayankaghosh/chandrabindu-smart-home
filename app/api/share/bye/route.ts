import { NextResponse } from "next/server";
import { homeOnly } from "@/lib/lanGuard";
import { peerFrom } from "@/lib/shareApi";
import { sharePresence } from "@/lib/sharePresence";

export const dynamic = "force-dynamic";

// Leave now instead of waiting for the 30 s expiry.
export async function POST(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const peer = peerFrom(req, body ?? {});
  if (peer instanceof NextResponse) return peer;
  sharePresence().bye(peer.peerId);
  return NextResponse.json({ ok: true });
}
