import fs from "node:fs";
import path from "node:path";
import { kindOf, ownerOf, PEOPLE, THEATRE } from "./drivePaths.ts";
import type { DriveKind, Person } from "./drivePaths.ts";
import { pruneShares } from "./driveShares.ts";

export type DriveEntry = {
  path: string; name: string; parent: string; owner: string; kind: DriveKind; size: number; mtime: number;
};

/** Every visible entry under `root`. `report.complete` turns false if any folder couldn't be read. */
export function walk(root: string, users: Person[], report?: { complete: boolean }): DriveEntry[] {
  const out: DriveEntry[] = [];
  const visit = (rel: string) => {
    let names: string[];
    try { names = fs.readdirSync(path.join(root, rel)); } catch { if (report) report.complete = false; return; }
    for (const name of names) {
      if (name.startsWith(".")) continue; // dotfiles and .uploads
      const p = rel ? `${rel}/${name}` : name;
      let st: fs.Stats;
      try { st = fs.lstatSync(path.join(root, p)); } catch { if (report) report.complete = false; continue; }
      if (st.isSymbolicLink()) continue;
      const isDir = st.isDirectory();
      out.push({
        path: p, name, parent: rel, owner: ownerOf(p, users), kind: kindOf(name, isDir),
        size: isDir ? 0 : st.size, mtime: st.mtimeMs,
      });
      if (isDir) visit(p);
    }
  };
  visit("");
  return out;
}

export const fold = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "others" is what other people share. "shared" is all one may see, asked for by apps from before Theatre/ and Drive/. */
export type DriveScope = "mine" | "others" | "theatre" | "shared";
export const parseScope = (v: string | null): DriveScope => (v === "mine" || v === "others" || v === "theatre" ? v : "shared");
/** Where a scope starts; `home` is the person's own folder. */
export const scopeRoot = (scope: DriveScope, home: string): string => ({ mine: home, others: PEOPLE, theatre: THEATRE, shared: "" })[scope];

/** Not in Theatre/Library/ (what describes the films) and not a subtitle file. */
export const isOwn = (e: DriveEntry): boolean => !e.path.startsWith("Theatre/Library/") && !/\.(srt|vtt|ass|ssa|sub)$/i.test(e.name);

export function searchEntries(
  all: DriveEntry[],
  q: string,
  opts: { scope: DriveScope; home: string; kind?: DriveKind; limit?: number; visible?: (e: DriveEntry) => boolean },
): DriveEntry[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length && !opts.kind) return [];
  const base = scopeRoot(opts.scope, opts.home);
  const scored: { e: DriveEntry; score: number }[] = [];
  for (const e of all) {
    if (base && e.path !== base && !e.path.startsWith(base + "/")) continue;
    if (opts.scope === "others" && `${e.path}/`.startsWith(`${opts.home}/`)) continue;
    if (opts.kind && e.kind !== opts.kind) continue;
    if (opts.visible && !opts.visible(e)) continue;
    const p = fold(e.path);
    if (!words.every((w) => p.includes(w))) continue;
    const n = fold(e.name);
    const inName = words.filter((w) => n.includes(w)).length;
    scored.push({ e, score: inName === words.length ? 2 : inName ? 1 : 0 });
  }
  scored.sort((a, b) => b.score - a.score || b.e.mtime - a.e.mtime);
  return scored.slice(0, opts.limit ?? 200).map((s) => s.e);
}

type ListOpts = { kind?: DriveKind; sort: "name" | "date" | "size" | "type"; order: "asc" | "desc"; visible?: (e: DriveEntry) => boolean };

export function listEntries(all: DriveEntry[], parent: string, opts: ListOpts): DriveEntry[] {
  return sortEntries(all.filter((e) => e.parent === parent), opts);
}

/** Folders first, then by the chosen key; drops entries of another kind or not visible. */
export function sortEntries(list: DriveEntry[], opts: ListOpts): DriveEntry[] {
  const dir = (e: DriveEntry) => (e.kind === "folder" ? 0 : 1);
  const byName = (a: DriveEntry, b: DriveEntry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  const key = {
    name: byName,
    date: (a: DriveEntry, b: DriveEntry) => a.mtime - b.mtime,
    size: (a: DriveEntry, b: DriveEntry) => a.size - b.size,
    type: (a: DriveEntry, b: DriveEntry) => a.kind.localeCompare(b.kind) || byName(a, b),
  }[opts.sort];
  const sign = opts.order === "desc" ? -1 : 1;
  return list
    .filter((e) => (!opts.kind || e.kind === opts.kind) && (!opts.visible || opts.visible(e)))
    .sort((a, b) => dir(a) - dir(b) || sign * key(a, b));
}

// Long enough for the several requests one opening of Drive makes, short enough that files copied straight onto the disk show.
// shortcut: re-walks the whole disk (a few ms for hundreds of files), check folder dates instead when it holds many thousands.
const MAX_AGE_MS = 3000;
type Cache = { root: string; at: number; /** How long the walk took, in ms. */ took: number; entries: DriveEntry[] } | null;
// On globalThis so every route bundle in the server process shares one index.
const g = globalThis as unknown as { __shcDriveIndex?: { c: Cache } };
const box = (g.__shcDriveIndex ??= { c: null });

export function getIndex(root: string, users: Person[]): DriveEntry[] {
  if (!box.c || box.c.root !== root || Date.now() - box.c.at > Math.max(MAX_AGE_MS, box.c.took * 20)) {
    const report = { complete: true };
    const from = Date.now();
    const entries = walk(root, users, report);
    // A big drive takes a while to walk, so it is walked less often: at most a twentieth of the time.
    box.c = { root, at: Date.now(), took: Date.now() - from, entries };
    // Forget shares of items gone from disk, only after a full walk of a mounted disk (an unplugged one reads empty).
    if (report.complete && box.c.entries.length) {
      try { pruneShares(new Set(box.c.entries.map((e) => e.path))); } catch { /* store unreadable: leave it */ }
    }
  }
  return box.c.entries;
}

export function invalidate(): void {
  box.c = null;
}

export function upsert(e: DriveEntry): void {
  if (!box.c) return;
  const i = box.c.entries.findIndex((x) => x.path === e.path);
  if (i >= 0) box.c.entries[i] = e;
  else box.c.entries.push(e);
}

/** The index entry for `rel` as it is on disk now. */
export const toEntry = (root: string, rel: string, users: Person[]): DriveEntry => {
  const st = fs.statSync(path.join(root, rel));
  const name = path.posix.basename(rel);
  return {
    path: rel, name, parent: path.posix.dirname(rel) === "." ? "" : path.posix.dirname(rel),
    owner: ownerOf(rel, users), kind: kindOf(name, st.isDirectory()), size: st.isDirectory() ? 0 : st.size, mtime: st.mtimeMs,
  };
};

/** Upsert `rel` and every folder above it (they may have just been created), instead of a full re-walk. */
export function upsertPath(root: string, rel: string, users: Person[]): void {
  if (!box.c) return;
  const segs = rel.split("/");
  for (let i = 1; i <= segs.length; i++) upsert(toEntry(root, segs.slice(0, i).join("/"), users));
}

export function removePrefix(p: string): void {
  if (!box.c) return;
  box.c.entries = box.c.entries.filter((x) => x.path !== p && !x.path.startsWith(p + "/"));
}
