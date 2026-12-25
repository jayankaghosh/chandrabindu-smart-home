import { NextResponse } from "next/server";
import { guard, sessionWatch } from "@/lib/auth";
import { gatewayConfigured, openGatewayEvents } from "@/lib/gateway";

export const dynamic = "force-dynamic";
// A long-lived stream — don't let the platform time it out.
export const maxDuration = 3600;
/** A device signed out from the web loses its stream this soon, and asking for it again tells it so. */
const RECHECK_MS = 5000;

// Server-Sent Events: relays the device gateway's real-time state stream to the
// browser (snapshot + live change/state events), so the dashboard updates
// instantly instead of polling. Requires a signed-in session.
//
// Returns 204 when there's no gateway to stream from; the client then falls
// back to interval polling. EventSource treats a non-200 as "closed", so it
// won't hammer this endpoint when no gateway is present.
export async function GET(req: Request) {
  const denied = guard();
  if (denied) return denied;
  if (!gatewayConfigured()) return new NextResponse(null, { status: 204 });

  const stillSignedIn = sessionWatch();
  const ctl = new AbortController();
  const timer = setInterval(() => stillSignedIn() || ctl.abort(), RECHECK_MS);
  ctl.signal.addEventListener("abort", () => clearInterval(timer));
  if (req.signal.aborted) ctl.abort();
  req.signal.addEventListener("abort", () => ctl.abort());
  const upstream = await openGatewayEvents(ctl.signal);
  if (!upstream || !upstream.body) {
    ctl.abort();
    return new NextResponse(null, { status: 204 });
  }

  // Pipe the gateway's SSE body straight through to the browser. When the
  // browser disconnects, req.signal aborts the upstream fetch (see openGatewayEvents).
  return new NextResponse(upstream.body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no", // disable proxy buffering (nginx)
    },
  });
}
