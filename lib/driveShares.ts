import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DrivePathError, ownerOf, PEOPLE, realRel } from "./drivePaths.ts";
import type { Person } from "./drivePaths.ts";
import type { DriveEntry } from "./driveIndex.ts";

// Which items inside people's own folders are visible to the whole house.
// data/driveShares.json = { "shared": ["Drive/joy/Photos/Trip", ...] } (drive-relative paths).

type Viewer = { username: string; role: "admin" | "user" };

const storeFile = (dataDir = path.join(process.cwd(), "data")) => path.join(dataDir, "driveShares.json");

/** The shared paths; a missing or corrupt store means nothing is shared. */
export function loadShares(dataDir?: string): Set<string> {
  try {
    const raw = JSON.parse(fs.readFileSync(storeFile(dataDir), "utf8"));
    return new Set(Array.isArray(raw?.shared) ? raw.shared.filter((s: unknown) => typeof s === "string" && s) : []);
  } catch {
    return new Set();
  }
}

/** The store as it is on disk for a change: missing = empty; unreadable = throw; unparseable = set aside, start empty. */
function readForUpdate(file: string): Set<string> {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return new Set();
    throw e;
  }
  try {
    const raw = JSON.parse(text);
    if (Array.isArray(raw?.shared)) return new Set(raw.shared.filter((s: unknown) => typeof s === "string" && s));
  } catch { /* fall through */ }
  fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
  return new Set();
}

/** Read, change and write back in one synchronous step (no await in between), via a temp file + rename. */
function update(change: (shares: Set<string>) => Set<string>): void {
  const file = storeFile();
  const before = readForUpdate(file);
  const next = change(new Set(before));
  if (next.size === before.size && [...next].every((p) => before.has(p))) return; // nothing changed: no write
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ shared: [...next].sort() }, null, 2));
  fs.renameSync(tmp, file);
}

const under = (p: string, prefix: string) => p === prefix || p.startsWith(prefix + "/");

export function setShared(rel: string, on: boolean): void {
  update((s) => {
    if (on) s.add(rel);
    else s.delete(rel);
    return s;
  });
}

/** Rewrite every shared path at or under `from` to sit under `to` (rename / move). */
export function renameShares(from: string, to: string): void {
  update((s) => new Set([...s].map((p) => (under(p, from) ? to + p.slice(from.length) : p))));
}

/** Forget every shared path at or under `prefix` (delete). */
export function dropShares(prefix: string): void {
  update((s) => new Set([...s].filter((p) => !under(p, prefix))));
}

/** After a rename or move: the flag follows the item, but in a house folder it is visible anyway. */
export function moveShares(from: string, to: string, users: Person[]): void {
  if (ownerOf(to, users) === "house") dropShares(from);
  else renameShares(from, to);
}

/** Forget everything shared from a removed user's folder (its name in any case). */
export function dropUserShares(folder: string): void {
  const home = `${PEOPLE}/${folder}`.toLowerCase();
  update((s) => new Set([...s].filter((p) => !under(p.toLowerCase(), home))));
}

/** Keep only shared paths that still exist (`present` = every path a complete walk found). */
export function pruneShares(present: Set<string>): void {
  update((s) => new Set([...s].filter((p) => present.has(p))));
}

/** `rel` itself if it is shared, else its nearest shared ancestor, else null. */
export function sharedVia(rel: string, shares: Set<string>): string | null {
  const segs = rel.split("/").filter(Boolean);
  for (let i = segs.length; i > 0; i--) {
    const p = segs.slice(0, i).join("/");
    if (shares.has(p)) return p;
  }
  return null;
}

export const parentOf = (rel: string): string => (rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");

/** Theatre, one's own folder and what others share. Admins see no more than that. */
export function canSee(rel: string, s: Viewer, users: Person[], shares: Set<string>): boolean {
  if (!rel || rel === PEOPLE) return true;
  const owner = ownerOf(rel, users);
  return owner === "house" || owner === s.username || sharedVia(rel, shares) !== null;
}

/** The visible items under a folder the viewer can't see: each shared root once, flattened. */
export function visibleRootsUnder(parent: string, all: DriveEntry[], s: Viewer, users: Person[], shares: Set<string>): DriveEntry[] {
  return all.filter((e) =>
    (parent ? e.path.startsWith(parent + "/") : true) &&
    canSee(e.path, s, users, shares) && !canSee(e.parent, s, users, shares));
}

/** 404 unless the viewer may see both the requested path and the real one behind it (symlinks). */
export function assertSees(root: string, rel: string, abs: string, s: Viewer, users: Person[], shares: Set<string>): void {
  if (!canSee(rel, s, users, shares) || !canSee(realRel(root, abs), s, users, shares)) throw new DrivePathError("Not found", 404);
}

/** Entries with their `shareInfo` added (list and search results). */
export const annotateShares = (list: DriveEntry[], users: Person[], shares: Set<string>) =>
  list.map((e) => ({ ...e, ...shareInfo(e.path, users, shares) }));

/** `shared` (itself or by a folder above) and `sharedVia` (that folder, when inherited) for a list entry. */
export function shareInfo(rel: string, users: Person[], shares: Set<string>): { shared: boolean; sharedVia?: string } {
  if (["house", ""].includes(ownerOf(rel, users))) return { shared: false };
  const via = sharedVia(parentOf(rel), shares);
  return via ? { shared: true, sharedVia: via } : { shared: shares.has(rel) };
}

/** Why this share change is refused (status + message), or null when it may go ahead. */
export function shareRefusal(
  rel: string, on: boolean, s: Viewer, users: Person[], shares: Set<string>,
): { status: 400 | 404 | 409; error: string } | null {
  const owner = ownerOf(rel, users);
  if (owner === "house") return { status: 400, error: "Everyone already sees Theatre" };
  // Someone else's item, visible or not, answers as if it weren't there.
  if (s.role !== "admin" && owner !== s.username) return { status: 404, error: "Not found" };
  if (rel.split("/").length < 3) return { status: 400, error: "That folder can't be shared" };
  const via = sharedVia(parentOf(rel), shares);
  if (!on && via) return { status: 409, error: `Shared by folder ${via.split("/").pop()}` };
  return null;
}
