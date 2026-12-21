import { NextResponse } from "next/server";
import { homeOnly } from "@/lib/lanGuard";
import { peerFrom } from "@/lib/shareApi";
import { sharePresence } from "@/lib/sharePresence";
import { readCapped, shareRelay } from "@/lib/shareRelay";

export const dynamic = "force-dynamic";

const MAX_PIECE = 1048576;
const FILE_ID = /^[A-Za-z0-9]{12}$/;

function piece(req: Request, side: "sender" | "receiver") {
  const peer = peerFrom(req);
  if (peer instanceof NextResponse) return peer;
  const q = new URL(req.url).searchParams;
  const other = q.get(side === "sender" ? "to" : "from") ?? "";
  const file = q.get("file") ?? "";
  const seq = Number(q.get("seq"));
  const pair = sharePresence().pairOf(peer.peerId);
  const ok = pair?.relay && pair[side] === peer.peerId && pair[side === "sender" ? "receiver" : "sender"] === other;
  if (!pair || !ok) return NextResponse.json({ error: "notPaired" }, { status: 403 });
  if (!FILE_ID.test(file) || !Number.isSafeInteger(seq) || seq < 0) return NextResponse.json({ error: "badRequest" }, { status: 400 });
  return { key: `${pair.sender}>${pair.receiver}`, file, seq };
}

// Sender uploads the next 1 MiB piece of a file (relay mode only).
export async function PUT(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  const p = piece(req, "sender");
  if (p instanceof NextResponse) return p;
  // Without Content-Length the full 1 MiB is reserved and the stream is cut off past it.
  const header = req.headers.get("content-length");
  const len = header === null ? MAX_PIECE : Number(header);
  if (!(len >= 1 && len <= MAX_PIECE)) return NextResponse.json({ error: "tooBig" }, { status: 413 });
  let r;
  try {
    r = await shareRelay().put(p.key, p.file, p.seq, { len, read: () => readCapped(req.body, len) });
  } catch {
    return NextResponse.json({ error: "badRequest" }, { status: 400 });
  }
  if ("ok" in r) return NextResponse.json(r);
  const status = { seq: 409, full: 429, busy: 503, gone: 410, tooBig: 413 }[r.error];
  return NextResponse.json(r, { status });
}

// Receiver fetches a piece; asking for seq n frees every piece below n.
export async function GET(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  const p = piece(req, "receiver");
  if (p instanceof NextResponse) return p;
  const r = await shareRelay().get(p.key, p.file, p.seq);
  if (r === "gone") return NextResponse.json({ error: "gone" }, { status: 410 });
  if (r === null) return new NextResponse(null, { status: 204 });
  return new NextResponse(r as BodyInit, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
}
