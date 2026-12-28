// Every device signed in with a pairing code, so its person can see it and sign it out from the web.
// Kept in data/linkedDevices.json; a revoked one stays there until its token would have run out. Never holds a token.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface LinkedDevice {
  id: string;
  username: string;
  /** What the device called itself when it was linked, e.g. "vega-tv". Empty for one linked before this list existed. */
  client: string;
  linkedAt: number;
  seenAt: number;
  expiresAt: number;
  /** The password it was linked under: a changed one ends its sign-in. */
  stamp: string;
  revoked?: boolean;
  /** From its last requests: its address at home and what software it says it is. */
  ip?: string;
  agent?: string;
  /** What it says about itself: the hardware, and the room picked in its settings. */
  model?: string;
  room?: string;
}

const FILE = () => path.join(process.cwd(), "data", "linkedDevices.json");
/** "Last used" is only written this often. */
const SEEN_EVERY_MS = 10 * 60_000;

/** A token's place in the list, which gives nothing of the token away. */
export const deviceId = (tokenPayload: string) => crypto.createHash("sha256").update(tokenPayload).digest("hex").slice(0, 24);

function read(): LinkedDevice[] {
  try {
    const d = JSON.parse(fs.readFileSync(FILE(), "utf8"));
    return Array.isArray(d?.devices) ? d.devices : [];
  } catch {
    return [];
  }
}

function write(devices: LinkedDevice[]) {
  const file = FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ devices: devices.filter((d) => d.expiresAt > Date.now()) }, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

export const isRevoked = (id: string) => read().some((d) => d.id === id && d.revoked);

/** Notes that a device was used just now. One the list doesn't know yet joins it. */
export function seenDevice(d: Omit<LinkedDevice, "client" | "seenAt">, client = "", now = Date.now()) {
  const all = read();
  const known = all.find((x) => x.id === d.id);
  if (known && now - known.seenAt < SEEN_EVERY_MS) return;
  if (known) Object.assign(known, { seenAt: now, ip: d.ip ?? known.ip, agent: d.agent ?? known.agent });
  else all.push({ ...d, client, seenAt: now });
  try {
    write(all);
  } catch {
    // A full disk must not refuse the request this came with.
  }
}

/** A device tells what it is, so its person can tell it from the others. */
export function describeDevice(id: string, about: { client?: unknown; model?: unknown; room?: unknown }) {
  const all = read();
  const d = all.find((x) => x.id === id);
  if (!d) return;
  const text = (v: unknown) => (typeof v === "string" ? v.replace(/[\s\p{C}]+/gu, " ").trim().slice(0, 60) : "");
  const next = { client: d.client || text(about.client), model: text(about.model), room: text(about.room) };
  if (d.client === next.client && d.model === next.model && d.room === next.room) return;
  Object.assign(d, next);
  write(all);
}

const KINDS: Record<string, string> = { "vega-tv": "Fire TV", "android-tv": "Android TV", telegram: "Telegram bot" };

/** "Living Room TV (Fire TV Stick)", or as much of that as is known. */
export function deviceLabel(d: Pick<LinkedDevice, "client" | "model" | "room" | "agent">): string {
  // The Android app's web library names itself; it is linked by code only on a TV.
  const kind = KINDS[d.client] ?? (d.client || (/okhttp/i.test(d.agent ?? "") ? "Android TV" : "Linked device"));
  const what = d.model || kind;
  if (!d.room) return what;
  return `${/\btv\b/i.test(d.room) ? d.room : `${d.room} TV`} (${what})`;
}

/** This person's devices that are still signed in, last used first. */
export const devicesOf = (username: string, stamp: string) =>
  read()
    .filter((d) => d.username.toLowerCase() === username.toLowerCase() && !d.revoked && d.stamp === stamp && d.expiresAt > Date.now())
    .sort((a, b) => b.seenAt - a.seenAt)
    .map((d) => ({ id: d.id, client: d.client, label: deviceLabel(d), ip: d.ip ?? null, linkedAt: d.linkedAt, seenAt: d.seenAt }));

/** Signs one of this person's devices out for good. False when it isn't theirs. */
export function revokeDevice(username: string, id: string): boolean {
  const all = read();
  const d = all.find((x) => x.id === id && x.username.toLowerCase() === username.toLowerCase());
  if (!d) return false;
  d.revoked = true;
  write(all);
  return true;
}

/** Everyone's TVs that are still signed in, last used first. */
export const linkedTvs = () =>
  read()
    .filter((d) => (d.client === "vega-tv" || d.client === "android-tv") && !d.revoked && d.expiresAt > Date.now())
    .sort((a, b) => b.seenAt - a.seenAt);
