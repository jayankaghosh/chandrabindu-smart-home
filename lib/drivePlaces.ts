// Where each person left the films and series on the drive, shared by every TV and browser they use.
// Each keeps its own copy and sends it here; the place saved last wins. Kept in data/drivePlaces/<username>.json.
import fs from "node:fs";
import path from "node:path";
import { theatrePath } from "./drivePaths.ts";

/** Films (and episodes) by path: "position:length:savedAt" in ms; under "seen:<path>" the place it had when last watched to the end. Series by id: "position:length:savedAt:episode path". */
export interface Places { films: Record<string, string>; series: Record<string, string> }

const FORMAT = { films: /^\d{1,15}:\d{1,15}(:\d{1,15})?$/, series: /^\d{1,15}:\d{1,15}:\d{1,15}:.{1,1024}$/ };
const KINDS = ["films", "series"] as const;
const MOST = 3000;
export const SEEN = "seen:";
const moved = (key: string) => (key.startsWith(SEEN) ? SEEN + theatrePath(key.slice(SEEN.length)) : theatrePath(key));

const fileFor = (user: string) =>
  path.join(process.cwd(), "data", "drivePlaces", `${user.toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, 64) || "user"}.json`);

const savedAt = (v: string) => Number(v.split(":", 3)[2] ?? 0);
const valid = (kind: (typeof KINDS)[number], o: unknown): [string, string][] =>
  Object.entries(o && typeof o === "object" ? o : {}).filter((e): e is [string, string] => !!e[0] && e[0].length <= 1024 && typeof e[1] === "string" && FORMAT[kind].test(e[1]))
    // A TV or browser may still hold places from before the films moved into Theatre/.
    .map(([k, v]) => [moved(k), kind === "films" ? v : v.replace(/^((?:\d+:){3})([\s\S]*)$/, (_, at, file) => at + theatrePath(file))]);

/** Takes in one device's places and gives back everyone's latest for this person. */
export function mergePlaces(user: string, sent: { films?: unknown; series?: unknown }, now = Date.now()): Places {
  const file = fileFor(user);
  let d: any = null;
  try { d = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* none yet */ }
  let changed = false;
  const merged = (kind: (typeof KINDS)[number]) => {
    const all = new Map<string, string>();
    for (const [key, v] of valid(kind, d?.[kind])) if (savedAt(v) >= savedAt(all.get(key) ?? "")) all.set(key, v);
    for (const [key, v] of valid(kind, sent[kind])) {
      // A device whose clock runs ahead must not win for ever.
      const value = savedAt(v) > now ? v.replace(/^(\d+:\d+:)\d+/, `$1${now}`) : v;
      const had = all.get(key);
      if (had !== undefined && savedAt(value) <= savedAt(had)) continue;
      all.set(key, value);
      changed = true;
    }
    // Watching it again moves its place back, and it must not look new then.
    if (kind === "films") for (const [key, v] of [...all]) {
      const [pos, dur] = v.split(":", 2).map(Number);
      if (key.startsWith(SEEN) || !dur || pos < dur * 0.95) continue;
      const had = all.get(SEEN + key);
      if (had !== undefined && savedAt(had) >= savedAt(v)) continue;
      all.set(SEEN + key, v);
      changed = true;
    }
    const kept = all.size > MOST ? [...all].sort((a, b) => savedAt(b[1]) - savedAt(a[1])).slice(0, MOST) : [...all];
    return Object.fromEntries(kept);
  };
  const places: Places = { films: merged("films"), series: merged("series") };
  if (changed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(places));
    fs.renameSync(`${file}.tmp`, file);
  }
  return places;
}
