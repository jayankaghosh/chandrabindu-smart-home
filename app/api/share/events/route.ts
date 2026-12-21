import { NextResponse } from "next/server";
import { homeOnly } from "@/lib/lanGuard";
import { peerFrom } from "@/lib/shareApi";
import { sharePresence } from "@/lib/sharePresence";

export const dynamic = "force-dynamic";
// A long-lived stream; don't let the platform time it out.
export const maxDuration = 3600;

// The peer's live feed: receivers around (peers), messages for it (signal), and peers that left (gone).
export async function GET(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  const peer = peerFrom(req);
  if (peer instanceof NextResponse) return peer;

  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      let open = true;
      let ka: ReturnType<typeof setInterval> | undefined;
      let detach = () => {};
      const write = (s: string) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          close();
        }
      };
      close = () => {
        if (!open) return;
        open = false;
        clearInterval(ka);
        detach();
        req.signal.removeEventListener("abort", close);
        try {
          controller.close();
        } catch {}
      };
      detach = sharePresence().attach(peer.peerId, (e) => write(`event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`), close);
      ka = setInterval(() => write(": ka\n\n"), 20_000);
      req.signal.addEventListener("abort", close);
    },
    cancel() {
      close();
    },
  });

  return new NextResponse(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
