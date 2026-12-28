import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { isOnboarded } from "@/lib/config";
import { deviceLabel } from "@/lib/linkedDevices";
import { createLinkRequest } from "@/lib/linkRequests";

export const dynamic = "force-dynamic";

/**
 * POST {client, model, hub}: a TV asks to be signed in, and gets the QR to show. No session yet, so no guard(): it gets nothing until a
 * signed-in person approves it. `hub` is the address the TV reaches the hub at, which a phone at home can open too.
 */
export async function POST(req: Request) {
  if (!isOnboarded()) return NextResponse.json({ error: "Not set up yet" }, { status: 409 });
  const body = await req.json().catch(() => null);
  const text = (v: unknown) => (typeof v === "string" ? v.replace(/[\s\p{C}]+/gu, " ").trim().slice(0, 60) : "");
  const hub = typeof body?.hub === "string" && URL.canParse(body.hub) ? new URL(body.hub) : null;
  if (!hub || !/^https?:$/.test(hub.protocol)) return NextResponse.json({ error: "Which hub is this?" }, { status: 400 });

  const r = createLinkRequest(deviceLabel({ client: text(body.client), model: text(body.model) }), req.headers.get("x-real-ip")?.trim() || null);
  if (!r) return NextResponse.json({ error: "Too many devices are asking. Try again in a few minutes." }, { status: 429 });
  const url = `${hub.origin}/link/${r.id}`;
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
  // One string of 0s and 1s per row: a TV draws the squares itself.
  const qr = Array.from({ length: size }, (_, y) => Array.from(data.slice(y * size, (y + 1) * size), (v) => (v ? 1 : 0)).join(""));
  return NextResponse.json({ id: r.id, secret: r.secret, url, qr, expiresAt: r.expiresAt });
}
