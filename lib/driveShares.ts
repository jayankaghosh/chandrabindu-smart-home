import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ownerOf } from "./drivePaths.ts";
import type { DriveEntry } from "./driveIndex.ts";

// Which items inside people's own folders are visible to the whole house.
// data/driveShares.json = { "shared": ["joy/Photos/Trip", ...] } (drive-relative paths).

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

/** Read, change and write back in one synchronous step (no await in between), via a temp file + rename. */
function update(change: (shares: Set<string>) => Set<string>): void {
  const file = storeFile();
  const next = change(loadShares());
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

export function canSee(rel: string, s: Viewer, users: string[], shares: Set<string>): boolean {
  if (s.role === "admin" || !rel) return true;
  const owner = ownerOf(rel, users);
  return owner === "house" || owner === s.username || sharedVia(rel, shares) !== null;
}

/** The visible items under a folder the viewer can't see: each shared root once, flattened. */
export function visibleRootsUnder(parent: string, all: DriveEntry[], s: Viewer, users: string[], shares: Set<string>): DriveEntry[] {
  return all.filter((e) =>
    (parent ? e.path.startsWith(parent + "/") : true) &&
    canSee(e.path, s, users, shares) && !canSee(e.parent, s, users, shares));
}

/** `shared` (itself or by a folder above) and `sharedVia` (that folder, when inherited) for a list entry. */
export function shareInfo(rel: string, users: string[], shares: Set<string>): { shared: boolean; sharedVia?: string } {
  if (ownerOf(rel, users) === "house") return { shared: false };
  const via = sharedVia(parentOf(rel), shares);
  return via ? { shared: true, sharedVia: via } : { shared: shares.has(rel) };
}

/** Why this share change is refused (status + message), or null when it may go ahead. */
export function shareRefusal(
  rel: string, on: boolean, s: Viewer, users: string[], shares: Set<string>,
): { status: 400 | 404 | 409; error: string } | null {
  const owner = ownerOf(rel, users);
  if (owner === "house") return { status: 400, error: "House folders are always visible" };
  // Someone else's item, visible or not, answers as if it weren't there.
  if (s.role !== "admin" && owner !== s.username) return { status: 404, error: "Not found" };
  if (!rel.includes("/")) return { status: 400, error: "That folder can't be shared" };
  const via = sharedVia(parentOf(rel), shares);
  if (!on && via) return { status: 409, error: `Shared by folder ${via.split("/").pop()}` };
  return null;
}
