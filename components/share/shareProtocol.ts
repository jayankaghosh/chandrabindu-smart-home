// Nearby Share peer protocol: pure helpers shared by every screen of the web client.

export type Ctl =
  | { t: "offer"; id: string; name: string; size: number; mime: string }
  | { t: "accept" | "done" | "received" | "cancel"; id: string }
  | { t: "close" };

export const CHUNK = 65536;
export const HIGH_WATER = 4194304;
export const LOW_WATER = 1048576;
export const MAX_IN_FLIGHT = 3;
export const RELAY_PIECE = 1048576;
export const CONNECT_TIMEOUT_MS = 10000;
export const BIG_FILE = 2147483648;

const ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const FILE_ID = /^[A-Za-z0-9]{12}$/;

export const encodeCtl = (m: Ctl) => JSON.stringify(m);

export function parseCtl(s: string): Ctl | null {
  if (typeof s !== "string" || new TextEncoder().encode(s).length > 4096) return null;
  let m: any;
  try {
    m = JSON.parse(s);
  } catch {
    return null;
  }
  if (!m || typeof m !== "object") return null;
  if (m.t === "close") return { t: "close" };
  if (typeof m.id !== "string" || !FILE_ID.test(m.id)) return null;
  if (m.t === "accept" || m.t === "done" || m.t === "received" || m.t === "cancel") return { t: m.t, id: m.id };
  if (m.t === "offer") {
    if (typeof m.name !== "string" || m.name.length > 255 || !Number.isSafeInteger(m.size) || m.size < 0 || typeof m.mime !== "string") return null;
    return { t: "offer", id: m.id, name: m.name, size: m.size, mime: m.mime };
  }
  return null;
}

export function newFileId(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => ID_CHARS[x % 62]).join("");
}

export function sliceRanges(size: number, step: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let at = 0; at < size; at += step) out.push([at, Math.min(at + step, size)]);
  return out;
}

/** Counts bytes of an incoming file against its announced size. */
export class Incoming {
  private got = 0;
  private size: number;
  constructor(size: number) {
    this.size = size;
  }
  add(n: number): "ok" | "over" {
    if (this.got + n > this.size) return "over";
    this.got += n;
    return "ok";
  }
  finish(): "ok" | "short" {
    return this.got === this.size ? "ok" : "short";
  }
}

export function cleanFileName(name: string, taken: Set<string>): string {
  let n = name.replace(/[/\\:]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "_").replace(/^[. ]+/, "");
  const dot = n.lastIndexOf(".");
  const ext = dot > 0 && n.length - dot <= 20 ? n.slice(dot) : ""; // a 300-char "extension" is not one
  if (n.length > 200) n = n.slice(0, Math.max(0, 200 - ext.length)) + ext;
  if (!n) n = "file";
  if (!taken.has(n)) return n;
  const e = n.lastIndexOf(".");
  const base = e > 0 ? n.slice(0, e) : n;
  const x = e > 0 ? n.slice(e) : "";
  for (let i = 2; ; i++) {
    const c = `${base} (${i})${x}`;
    if (!taken.has(c)) return c;
  }
}

export const deviceKind = (coarse: boolean, minSide: number): "phone" | "tablet" | "computer" =>
  coarse ? (minSide < 600 ? "phone" : "tablet") : "computer";

export const needsBigFileWarning = (size: number) => size > BIG_FILE;

/** Bytes over the last 2 seconds. */
export class Speed {
  private ev: Array<[number, number]> = [];
  private now: () => number;
  constructor(now: () => number) {
    this.now = now;
  }
  add(bytes: number) {
    this.ev.push([this.now(), bytes]);
  }
  perSecond(): number {
    const from = this.now() - 2000;
    this.ev = this.ev.filter(([t]) => t >= from);
    return this.ev.reduce((a, [, b]) => a + b, 0) / 2;
  }
}

export const pendingCopy = (name: string, reason: "declined" | "busy" | "timeout") =>
  reason === "busy" ? `${name} is receiving from someone else` : reason === "timeout" ? `${name} didn't answer` : `${name} declined`;

/** Runs async steps one after another in call order (relay-mode signals race over parallel POSTs otherwise). */
export function serial() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const next = tail.then(fn, fn);
    tail = next.catch(() => {});
    return next;
  };
}

/** Receive rows accepted before the switch to relay: re-send accept and start relay GETs for them. */
export const relayResumes = <T extends { dir: string; status: string; relayStarted?: boolean }>(rows: T[]) =>
  rows.filter((r) => r.dir === "receive" && r.status === "active" && !r.relayStarted);

/** Contract close order: ctl close (sent before the first await), then bye, then close the connection. */
export async function closeSequence(io: { sendClose: () => unknown; bye: () => Promise<unknown> | unknown; closePc: () => void }) {
  const sent = io.sendClose();
  try {
    await sent;
    await io.bye();
  } catch {}
  io.closePc();
}

/** How long an unexpected ctl close waits for a close/bye before it counts as the partner leaving. */
export const CLOSE_GRACE_MS = 2000;
