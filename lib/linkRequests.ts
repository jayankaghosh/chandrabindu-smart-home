// A TV that wants to sign in shows a QR; a signed-in phone that scans it approves it; the TV, which has been asking, then gets an
// ordinary pairing code (lib/pairing.ts) and signs in with that. The QR holds the request's id only. What the TV asks with is a
// secret that is never shown, so whoever photographs the screen gets nothing.
// Kept in memory: a request lasts minutes, and after a restart the TV makes a new one.
import crypto from "node:crypto";
import { PAIRING_TTL_MS } from "./pairing";

export interface LinkRequest {
  id: string;
  secret: string;
  device: string;
  ip: string | null;
  expiresAt: number;
  /** Who approved it. */
  username?: string;
}

/** More TVs than any house has; a flood can't fill the memory. */
const MAX = 50;
const held = globalThis as { __linkRequests?: LinkRequest[] };
// On globalThis, as each route is bundled with its own copy of this file.
const live = () => (held.__linkRequests = (held.__linkRequests ?? []).filter((r) => r.expiresAt > Date.now()));
const random = () => crypto.randomBytes(16).toString("base64url");

/** Null when too many are waiting already. */
export function createLinkRequest(device: string, ip: string | null): LinkRequest | null {
  const all = live();
  if (all.length >= MAX) return null;
  const r = { id: random(), secret: random(), device, ip, expiresAt: Date.now() + PAIRING_TTL_MS };
  all.push(r);
  return r;
}

/** One that still waits for a person. */
export const waitingRequest = (id: string) => live().find((r) => r.id === id && !r.username) ?? null;
export const requestBySecret = (secret: string) => live().find((r) => r.secret === secret) ?? null;

export function approveRequest(id: string, username: string): LinkRequest | null {
  const r = waitingRequest(id);
  if (r) r.username = username;
  return r;
}
