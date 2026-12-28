// The house's TVs and their remote. A TV is one that signed in with a code (lib/linkedDevices.ts); keys reach it over its own
// developer connection (adb), which works whatever is on screen. adb comes from Android's platform-tools: see CLAUDE.md.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ipInCidr } from "./lanNet";
import { linkedTvs } from "./linkedDevices";
import { TvError } from "./tvError";
import { isSetKey, pressSet, setOf } from "./tvSets";

export interface Tv {
  /** Its address at home. */
  id: string;
  name: string;
  model: string;
  kind: string;
  /** Null when no room is picked in its settings, or that room is gone. */
  roomId: string | null;
  room: string;
  /** The check of the TV set it is plugged into. The apps show the remote once it is "ok", and `note` when it isn't. */
  set: { state: "unchecked" | "ok" | "unsupported"; name: string | null; note: string | null };
}

function theSet(id: string): Tv["set"] {
  const s = setOf(id), name = s?.name || null;
  if (!s) return { state: "unchecked", name, note: "This TV has to be checked before it can be controlled from here." };
  if (s.works) return { state: "ok", name, note: null };
  return { state: "unsupported", name, note: `This TV can't be controlled from this app, because ${name ?? "its model"} isn't supported.` };
}

const HOME_NETS = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Each TV once, however many people use it. */
export function listTvs(rooms: { id: string; name: string }[]): Tv[] {
  const tvs: Tv[] = [];
  // Last used first, so what a TV said most lately counts.
  for (const d of linkedTvs()) {
    const id = (d.ip ?? "").replace(/^::ffff:/i, "");
    if (!HOME_NETS.some((n) => ipInCidr(id, n))) continue;
    const said = d.room ?? "", model = d.model ?? "";
    const known = tvs.find((t) => t.id === id);
    const room = rooms.find((r) => same(r.name, said));
    if (known) {
      // Someone else's sign-in there may know the room.
      if (!known.room && said) Object.assign(known, { room: room?.name ?? said, roomId: room?.id ?? null });
      continue;
    }
    // The same TV at an address it had before.
    if (said && tvs.some((t) => t.kind === d.client && t.model === model && same(t.room, said))) continue;
    tvs.push({ id, name: "", model, kind: d.client, roomId: room?.id ?? null, room: room?.name ?? said, set: theSet(id) });
  }
  for (const t of tvs) t.name = !t.room ? t.model || "TV" : /\btv\b/i.test(t.room) ? t.room : `${t.room} TV`;
  return tvs.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every key a remote has here: Android's key code, and the name Vega uses. Vega takes SELECT and does nothing with it. */
const KEYS = {
  up: [19, "UP"], down: [20, "DOWN"], left: [21, "LEFT"], right: [22, "RIGHT"], ok: [23, "ENTER"],
  back: [4, "BACK"], home: [3, "HOMEPAGE"],
  playPause: [85, "PLAYPAUSE"], rewind: [89, "REWIND"], forward: [90, "FASTFORWARD"],
  volumeUp: [24, "VOLUMEUP"], volumeDown: [25, "VOLUMEDOWN"], mute: [164, "MUTE"], power: [26, "POWER"],
} as const;
export type TvKey = keyof typeof KEYS;
export const isTvKey = (k: unknown): k is TvKey => typeof k === "string" && Object.hasOwn(KEYS, k);

export { TvError };

function adbPath(): string {
  const own = path.join(os.homedir(), "platform-tools", "adb");
  return process.env.ADB_PATH || (fs.existsSync(own) ? own : "adb");
}

/** What adb said, whether or not it worked. */
const adb = (args: string[], timeout: number) =>
  new Promise<{ ok: boolean; said: string }>((resolve, reject) =>
    execFile(adbPath(), args, { timeout }, (e, out, err) =>
      (e as NodeJS.ErrnoException | null)?.code === "ENOENT"
        ? reject(new TvError("The TV remote isn't set up on the hub yet."))
        : resolve({ ok: !e, said: `${out}${err}` }),
    ),
  );

async function send(tv: Tv, key: TvKey) {
  // An Android device may pass these on, or be the TV itself; a Vega stick only ever turns itself up.
  if (isSetKey(key) && (tv.set.state === "unsupported" || (tv.set.state === "unchecked" && tv.kind === "vega-tv"))) throw new TvError(tv.set.note!);
  if (await pressSet(tv.id, key)) return;
  const at = `${tv.id}:5555`;
  const [code, name] = KEYS[key];
  const press = () => adb(["-s", at, "shell", ...(tv.kind === "vega-tv" ? ["inputd-cli", "button_press", `KEY_${name}`] : ["input", "keyevent", String(code)])], 6000);
  let r = await press();
  if (!r.ok) {
    // A TV that slept or changed networks leaves a dead connection behind.
    await adb(["disconnect", at], 3000);
    const c = await adb(["connect", at], 6000);
    if (/authenticat|unauthorized/i.test(c.said)) throw new TvError(`Choose Allow on ${tv.name}'s screen, then try again.`);
    if (!/^(already )?connected/im.test(c.said)) throw new TvError(`${tv.name} can't be reached. Is it on, with ADB debugging turned on in its developer options?`);
    r = await press();
  }
  if (/unauthorized/i.test(r.said)) throw new TvError(`Choose Allow on ${tv.name}'s screen, then try again.`);
  // Vega's tool says a key is wrong and still reports success.
  if (!r.ok || /invalid button/i.test(r.said)) throw new TvError(`${tv.name} didn't take that key.`);
}

const queues = new Map<string, { last: Promise<unknown>; waiting: number }>();

/** Presses one key. Presses reach a TV in the order they were made. */
export async function pressKey(tv: Tv, key: TvKey): Promise<void> {
  const q = queues.get(tv.id) ?? { last: Promise.resolve(), waiting: 0 };
  queues.set(tv.id, q);
  // A TV that hangs must not be sent a pile of old presses once it wakes.
  if (q.waiting >= 8) throw new TvError(`${tv.name} is still busy with the last presses.`);
  q.waiting++;
  const mine = q.last.catch(() => {}).then(() => send(tv, key)).finally(() => q.waiting--);
  q.last = mine;
  return mine;
}
