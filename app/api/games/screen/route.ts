import { NextResponse } from "next/server";
import { guard, sessionWatch } from "@/lib/auth";
import { getHouseName } from "@/lib/config";
import { homeOnly } from "@/lib/lanGuard";
import { tvScreens } from "@/lib/tvScreens/screens";

export const dynamic = "force-dynamic";
// A long-lived stream; don't let the platform time it out.
export const maxDuration = 3600;

const ID = /^[\w-]{8,64}$/;

// Game Nights as the TV apps draw it themselves: every page as plain things with a place (lib/tvScreens). ?sid= is the
// app's own name for its screen, so a dropped stream finds the same page again. ?keep= is what the app kept for the pages.
// ?fonts= names the ones an app that can't load any was built with. ?can=lead: it can move things after a lead (nodes.ts).
export async function GET(req: Request) {
  const denied = homeOnly(req) ?? guard();
  if (denied) return denied;
  const q = new URL(req.url).searchParams, sid = q.get("sid") ?? "";
  if (!ID.test(sid)) return NextResponse.json({ error: "Unknown request" }, { status: 400 });
  const keep: Record<string, string> = {};
  try { for (const [k, v] of Object.entries(JSON.parse(q.get("keep") || "{}")).slice(0, 20)) if (/^games-[\w-]{1,20}$/.test(k) && typeof v === "string" && v.length < 200) keep[k] = v; } catch { /* starts with nothing kept */ }
  const fonts = q.get("fonts")?.split(",").slice(0, 300) ?? null, screen = tvScreens().get(sid, keep, fonts, q.get("can") === "lead", getHouseName());
  if (!screen) return NextResponse.json({ error: "Game Nights is open on too many TVs." }, { status: 429 });
  const stillSignedIn = sessionWatch();

  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      let open = true, hide = () => {};
      const write = (s: string) => {
        if (!open) return;
        // A TV that stopped reading: it opens a new line, and gets the page whole.
        if ((controller.desiredSize ?? 0) < -200) return close();
        try { controller.enqueue(enc.encode(s)); } catch { close(); }
      };
      const ka = setInterval(() => (stillSignedIn() ? write("event: beat\ndata: 1\n\n") : close()), 10_000);
      close = () => {
        if (!open) return;
        open = false;
        clearInterval(ka);
        hide();
        req.signal.removeEventListener("abort", close);
        try { controller.close(); } catch {}
      };
      req.signal.addEventListener("abort", close);
      hide = screen.show((m) => write(`data: ${JSON.stringify(m)}\n\n`), () => close());
      if (req.signal.aborted) close();
    },
    cancel() { close(); },
  });
  return new NextResponse(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}

// What the remote does there: {sid, press: id} | {sid, focus: id} | {sid, back: 1} | {sid, here: 1} (to every beat) | {sid, bye: 1}.
export async function POST(req: Request) {
  const denied = homeOnly(req) ?? guard();
  if (denied) return denied;
  const m = await req.json().catch(() => null), screen = typeof m?.sid === "string" ? tvScreens().find(m.sid) : undefined;
  if (!screen) return NextResponse.json({ error: "That screen is gone." }, { status: 404 });
  screen.here();
  if (m.here) return NextResponse.json({ ok: true });
  if (Number.isInteger(m.press)) screen.tell({ press: m.press });
  else if (Number.isInteger(m.focus)) screen.tell({ focus: m.focus });
  else if (m.back) screen.tell({ back: 1 });
  else if (m.bye) screen.close();
  else return NextResponse.json({ error: "Unknown request" }, { status: 400 });
  return NextResponse.json({ ok: true });
}
