import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { guard, sessionWatch } from "@/lib/auth";
import { PLAYER_COOKIE, gameRoom } from "@/lib/games/hub";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";
// A long-lived stream; don't let the platform time it out.
export const maxDuration = 3600;

// What one screen shows, sent whole each time it changes: ?as=host for a TV or desktop (signed in), else a player's phone.
export async function GET(req: Request) {
  const host = new URL(req.url).searchParams.get("as") === "host";
  const denied = homeOnly(req) ?? (host ? guard() : null);
  if (denied) return denied;
  const stillSignedIn = host ? sessionWatch() : null;
  const room = gameRoom();
  const player = host ? null : room.idOf(cookies().get(PLAYER_COOKIE)?.value) ?? null;

  let close = () => {};
  let full = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      let open = true;
      let detach: (() => void) | null = null;
      const write = (s: string) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          close();
        }
      };
      // An event, not a comment, so the page can tell a quiet game from a hub that lost its power.
      const ka = setInterval(() => (stillSignedIn && !stillSignedIn() ? close() : write("event: beat\ndata: 1\n\n")), 10_000);
      close = () => {
        if (!open) return;
        open = false;
        clearInterval(ka);
        detach?.();
        req.signal.removeEventListener("abort", close);
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", close);
      detach = room.attach(host ? { host: true } : { player, code: new URL(req.url).searchParams.get("c") ?? undefined }, (json) => write(`data: ${json}\n\n`));
      if (!detach) { full = true; close(); }
      else if (req.signal.aborted) close();
    },
    cancel() {
      close();
    },
  });
  if (full) return NextResponse.json({ error: "busy" }, { status: 429 });

  return new NextResponse(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
