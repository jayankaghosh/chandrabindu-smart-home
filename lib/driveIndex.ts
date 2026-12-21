import fs from "node:fs";
import path from "node:path";
import { kindOf, ownerOf } from "./drivePaths.ts";
import type { DriveKind } from "./drivePaths.ts";

export type DriveEntry = {
  path: string; name: string; parent: string; owner: string; kind: DriveKind; size: number; mtime: number;
};

export function walk(root: string, users: string[]): DriveEntry[] {
  const out: DriveEntry[] = [];
  const visit = (rel: string) => {
    let names: string[];
    try { names = fs.readdirSync(path.join(root, rel)); } catch { return; }
    for (const name of names) {
      if (name.startsWith(".")) continue; // dotfiles and .uploads
      const p = rel ? `${rel}/${name}` : name;
      let st: fs.Stats;
      try { st = fs.lstatSync(path.join(root, p)); } catch { continue; }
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

export const scopeRoot = (scope: "mine" | "shared", user: string): string => (scope === "mine" ? user : "");

export function searchEntries(
  all: DriveEntry[],
  q: string,
  opts: { scope: "mine" | "shared"; user: string; kind?: DriveKind; limit?: number },
): DriveEntry[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const base = scopeRoot(opts.scope, opts.user);
  const scored: { e: DriveEntry; score: number }[] = [];
  for (const e of all) {
    if (base && e.path !== base && !e.path.startsWith(base + "/")) continue;
    if (opts.kind && e.kind !== opts.kind) continue;
    const p = fold(e.path);
    if (!words.every((w) => p.includes(w))) continue;
    const n = fold(e.name);
    const inName = words.filter((w) => n.includes(w)).length;
    scored.push({ e, score: inName === words.length ? 2 : inName ? 1 : 0 });
  }
  scored.sort((a, b) => b.score - a.score || b.e.mtime - a.e.mtime);
  return scored.slice(0, opts.limit ?? 200).map((s) => s.e);
}

export function listEntries(
  all: DriveEntry[],
  parent: string,
  opts: { kind?: DriveKind; sort: "name" | "date" | "size" | "type"; order: "asc" | "desc" },
): DriveEntry[] {
  const dir = (e: DriveEntry) => (e.kind === "folder" ? 0 : 1);
  const byName = (a: DriveEntry, b: DriveEntry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  const key = {
    name: byName,
    date: (a: DriveEntry, b: DriveEntry) => a.mtime - b.mtime,
    size: (a: DriveEntry, b: DriveEntry) => a.size - b.size,
    type: (a: DriveEntry, b: DriveEntry) => a.kind.localeCompare(b.kind) || byName(a, b),
  }[opts.sort];
  const sign = opts.order === "desc" ? -1 : 1;
  return all
    .filter((e) => e.parent === parent && (!opts.kind || e.kind === opts.kind))
    .sort((a, b) => dir(a) - dir(b) || sign * key(a, b));
}

const MAX_AGE_MS = 10 * 60 * 1000;
let cache: { root: string; at: number; entries: DriveEntry[] } | null = null;

export function getIndex(root: string, users: string[]): DriveEntry[] {
  if (!cache || cache.root !== root || Date.now() - cache.at > MAX_AGE_MS) {
    cache = { root, at: Date.now(), entries: walk(root, users) };
  }
  return cache.entries;
}

export function invalidate(): void {
  cache = null;
}

export function upsert(e: DriveEntry): void {
  if (!cache) return;
  const i = cache.entries.findIndex((x) => x.path === e.path);
  if (i >= 0) cache.entries[i] = e;
  else cache.entries.push(e);
}

export function removePrefix(p: string): void {
  if (!cache) return;
  cache.entries = cache.entries.filter((x) => x.path !== p && !x.path.startsWith(p + "/"));
}
