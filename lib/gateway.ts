// Client for the device gateway daemon (device-gateway/). When GATEWAY_URL is
// set, lib/local.ts routes status reads + commands through the gateway so the
// gateway is the single local client per device (no LAN-connection contention,
// and reads come from its warm cache). If the gateway is unreachable, callers
// fall back to opening direct connections — and since a down gateway holds no
// connections, that fallback can't contend with it either.
//
// Opt-in: with GATEWAY_URL unset, none of this runs and the app behaves exactly
// as before.

import type { CommandRequest, DeviceStatus } from "./types";

const GATEWAY_URL = (process.env.GATEWAY_URL || "").replace(/\/+$/, "");
const GATEWAY_SECRET = process.env.GATEWAY_SECRET || "";
const TIMEOUT_MS = 3000;
/** For calls that wait on a panel: longer than the gateway's own 6 s limit, so its answer gets here. */
export const deviceWait = { ms: 8000 };
const BREAKER_MS = 15000; // after a failed reach, skip the gateway this long

// When the gateway looks down, stop trying it for a bit so we don't add a
// timeout to every request while it's offline.
let downUntil = 0;

/** Thrown when the gateway itself can't be reached — signals "fall back to direct". */
export class GatewayUnavailable extends Error {}

export function gatewayConfigured(): boolean {
  return GATEWAY_URL !== "";
}

async function gwFetch(path: string, init?: RequestInit, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { ...((init?.headers as Record<string, string>) || {}) };
    if (GATEWAY_SECRET) headers["x-gateway-secret"] = GATEWAY_SECRET;
    return await fetch(`${GATEWAY_URL}${path}`, { ...init, headers, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function breakerOpen(): boolean {
  return Date.now() < downUntil;
}

/**
 * A call that waits on one panel. No answer in time is that panel being slow, not the gateway
 * being down: going direct would fight the gateway for the panel's only connection.
 */
async function deviceFetch(path: string, init?: RequestInit): Promise<Response> {
  if (!gatewayConfigured() || breakerOpen()) throw new GatewayUnavailable();
  try {
    return await gwFetch(path, init, deviceWait.ms);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("Device is not reachable right now.");
    downUntil = Date.now() + BREAKER_MS;
    throw new GatewayUnavailable();
  }
}

/**
 * Live status via the gateway. Throws GatewayUnavailable if the gateway can't be
 * reached (caller should fall back to a direct read). Throws a normal Error if
 * the gateway is up but the device isn't currently reachable (caller should NOT
 * fall back — going direct would fight the gateway's connection).
 */
export async function gatewayGetStatus(id: string, fresh = false): Promise<DeviceStatus[]> {
  // fresh: the gateway asks the device itself instead of answering from cache.
  const res = await deviceFetch(`/status/${encodeURIComponent(id)}${fresh ? "?fresh=1" : ""}`);
  if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
  const data = await res.json().catch(() => null);
  if (!data) throw new Error("Bad gateway response");
  if (!data.connected) throw new Error("Device is not reachable right now.");
  return Object.entries((data.status as Record<string, unknown>) || {}).map(
    ([code, value]) => ({ code, value }),
  );
}

/**
 * Open the gateway's long-lived SSE event stream. Uses the caller's AbortSignal
 * (NOT the short request timeout) so the stream stays open until the browser
 * disconnects. Returns null if the gateway isn't configured/reachable.
 */
export async function openGatewayEvents(signal: AbortSignal): Promise<Response | null> {
  if (!gatewayConfigured()) return null;
  const headers: Record<string, string> = { accept: "text/event-stream" };
  if (GATEWAY_SECRET) headers["x-gateway-secret"] = GATEWAY_SECRET;
  try {
    const res = await fetch(`${GATEWAY_URL}/events`, { headers, signal });
    if (!res.ok || !res.body) return null;
    return res;
  } catch {
    return null;
  }
}

export interface GatewayHealth {
  configured: boolean;
  reachable: boolean;
  total?: number;
  connected?: number;
}

/** Non-secret gateway health for the settings UI. Never throws. */
export async function gatewayHealth(): Promise<GatewayHealth> {
  if (!gatewayConfigured()) return { configured: false, reachable: false };
  try {
    const res = await gwFetch("/health");
    if (!res.ok) return { configured: true, reachable: false };
    const d = await res.json();
    return { configured: true, reachable: true, total: d.total, connected: d.connected };
  } catch {
    return { configured: true, reachable: false };
  }
}

/** Ask the gateway to rebuild all device connections from a fresh catalog. */
export async function gatewayReinit(): Promise<{ total: number; connected: number }> {
  if (!gatewayConfigured()) {
    throw new Error("The device gateway is not configured (GATEWAY_URL is not set).");
  }
  let res: Response;
  try {
    res = await gwFetch("/reinit", { method: "POST" });
  } catch {
    throw new Error("Couldn't reach the device gateway. Is it running?");
  }
  if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
  const d = await res.json().catch(() => ({}) as any);
  return { total: d.total ?? 0, connected: d.connected ?? 0 };
}

/** A readings popup is open: ask the gateway to refresh this device's readings every second for a while. */
export async function gatewayWatchReadings(id: string): Promise<void> {
  if (!gatewayConfigured() || breakerOpen()) return;
  await gwFetch(`/readings/${encodeURIComponent(id)}/watch`, { method: "POST" });
}

/** Send commands via the gateway. Same fallback semantics as gatewayGetStatus. */
export async function gatewayCommand(
  id: string,
  commands: CommandRequest[],
  { allowMainsOff = false }: { allowMainsOff?: boolean } = {},
): Promise<void> {
  const res = await deviceFetch(`/command/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(allowMainsOff ? { commands, allowMainsOff } : { commands }),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}) as any);
    throw new Error(d?.error || `Gateway returned ${res.status}`);
  }
}

/** Apple Home bridge status as reported by the gateway. */
export interface HomekitStatus {
  enabled: boolean;
  running: boolean;
  paired: boolean;
  setupCode: string | null;
  setupURI: string | null;
  port: number;
  rooms: number;
  controls: number;
  routines: number;
  error: string | null;
}

/** The gateway's HomeKit bridge status, or null if the gateway can't be reached. */
export async function gatewayHomekitStatus(): Promise<HomekitStatus | null> {
  if (!gatewayConfigured()) return null;
  try {
    const res = await gwFetch("/homekit");
    if (!res.ok) return null;
    return (await res.json()) as HomekitStatus;
  } catch {
    return null;
  }
}

/** Forget every Apple Home pairing and generate a new setup code. */
export async function gatewayHomekitReset(): Promise<HomekitStatus> {
  if (!gatewayConfigured()) throw new Error("The device gateway is not configured (GATEWAY_URL is not set).");
  let res: Response;
  try {
    res = await gwFetch("/homekit/reset", { method: "POST" });
  } catch {
    throw new Error("Couldn't reach the device gateway. Is it running?");
  }
  const d = await res.json().catch(() => ({}) as any);
  if (!res.ok) throw new Error(d?.error || `Gateway returned ${res.status}`);
  return d as HomekitStatus;
}
