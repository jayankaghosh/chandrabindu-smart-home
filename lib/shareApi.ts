import os from "node:os";
import { NextResponse } from "next/server";
import { isHomeAddress, lanSubnets } from "./lanNet";
import { sharePresence, type PeerInfo } from "./sharePresence";

/** The peer named by `peerId` + `peerToken` (from the JSON body, else the query string), or a 401. */
export function peerFrom(req: Request, body?: { peerId?: string; peerToken?: string }): PeerInfo | NextResponse {
  const q = new URL(req.url).searchParams;
  const peerId = body ? body.peerId : q.get("peerId");
  const peerToken = body ? body.peerToken : q.get("peerToken");
  const peer = sharePresence().auth(String(peerId ?? ""), String(peerToken ?? ""));
  return peer ?? NextResponse.json({ error: "badPeer" }, { status: 401 });
}

/** The client's LAN IPv4 from nginx's X-Real-IP, or null (no header in dev, or not a home address). */
export function realIp(req: Request): string | null {
  const ip = req.headers.get("x-real-ip")?.trim().replace(/^::ffff:/i, "");
  if (!ip || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
  return isHomeAddress(ip, lanSubnets(os.networkInterfaces(), process.env.LAN_SUBNETS), false) ? ip : null;
}
