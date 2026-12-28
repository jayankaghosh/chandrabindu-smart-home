import { NextResponse } from "next/server";
import { requestBySecret } from "@/lib/linkRequests";
import { createPairingCode } from "@/lib/pairing";

export const dynamic = "force-dynamic";

/** POST {secret}: the TV asks whether it was approved. The code it then gets is redeemed at /api/pairing/token like a typed one. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const r = typeof body?.secret === "string" ? requestBySecret(body.secret) : null;
  if (!r) return NextResponse.json({ state: "gone" });
  if (!r.username) return NextResponse.json({ state: "waiting" });
  // Made anew each time, so an answer that got lost costs nothing.
  return NextResponse.json({ state: "approved", code: createPairingCode(r.username).code });
}
