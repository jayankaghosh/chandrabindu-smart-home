import fs from "node:fs";
import path from "node:path";

export type DriveKind = "folder" | "image" | "video" | "audio" | "pdf" | "text" | "other";

export class DrivePathError extends Error {
  status: 400 | 403 | 404;
  constructor(message: string, status: 400 | 403 | 404) {
    super(message);
    this.status = status;
  }
}

const KINDS: Record<Exclude<DriveKind, "folder" | "other">, string[]> = {
  image: ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp"],
  video: ["mp4", "m4v", "mov", "webm", "mkv"],
  audio: ["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus"],
  pdf: ["pdf"],
  text: ["txt", "md", "csv", "json", "log"],
};

const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", bmp: "image/bmp",
  mp4: "video/mp4", m4v: "video/x-m4v", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", flac: "audio/flac",
  ogg: "audio/ogg", opus: "audio/ogg",
  pdf: "application/pdf",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json", log: "text/plain",
};

const extOf = (name: string) => path.extname(name).slice(1).toLowerCase();

export function kindOf(name: string, isDir: boolean): DriveKind {
  if (isDir) return "folder";
  const e = extOf(name);
  for (const [k, exts] of Object.entries(KINDS)) if (exts.includes(e)) return k as DriveKind;
  return "other";
}

export const mimeOf = (name: string): string => MIME[extOf(name)] ?? "application/octet-stream";

/** Normalise a drive-relative path ("" is the root). */
export function cleanRel(rel: string): string {
  if (rel.includes("\0")) throw new DrivePathError("Bad path", 400);
  const parts = rel.replace(/\\/g, "/").split("/").filter(Boolean);
  for (const p of parts) {
    if (p === "." || p === ".." || p.startsWith(".uploads")) throw new DrivePathError("Bad path", 400);
  }
  return parts.join("/");
}

const inside = (root: string, p: string) => p === root || p.startsWith(root + path.sep);

/** Absolute path for `rel` that is guaranteed to stay under the real root, symlinks included. */
export function resolveInRoot(root: string, rel: string, mustExist = false): string {
  const realRoot = fs.realpathSync(root);
  let abs = path.resolve(realRoot, cleanRel(rel));
  if (!inside(realRoot, abs)) throw new DrivePathError("Outside the drive", 403);
  // Walk up to the deepest entry that exists (lstat, so a dangling symlink counts as existing).
  let existing = abs;
  const rest: string[] = [];
  for (;;) {
    try { fs.lstatSync(existing); break; } catch { /* missing */ }
    if (existing === realRoot) break;
    rest.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  if (rest.length && mustExist) throw new DrivePathError("Not found", 404);
  let real: string;
  try { real = fs.realpathSync(existing); } catch { throw new DrivePathError("Outside the drive", 403); }
  if (!inside(realRoot, real)) throw new DrivePathError("Outside the drive", 403);
  return path.join(real, ...rest);
}

/** The username a path belongs to (its first segment, any case, as the canonical name), else "house". */
export function ownerOf(rel: string, users: string[]): string {
  const first = rel.split("/").filter(Boolean)[0]?.toLowerCase();
  return (first && users.find((u) => u.toLowerCase() === first)) || "house";
}

/** `abs` (a resolved, real path) as a drive-relative path against the real root. */
export const realRel = (root: string, abs: string): string =>
  path.relative(fs.realpathSync(root), abs).split(path.sep).join("/");

export function canWrite(
  rel: string,
  s: { username: string; role: "admin" | "user" },
  users: string[],
): boolean {
  if (!rel.split("/").filter(Boolean).length) return false;
  return s.role === "admin" || ownerOf(rel, users) === s.username;
}

/** May this person add things inside folder `rel`? Like canWrite, but admins may also add house folders at the root. */
export const canAddTo = (rel: string, s: { username: string; role: "admin" | "user" }, users: string[]): boolean =>
  rel === "" ? s.role === "admin" : canWrite(rel, s, users);

/** `a.jpg` -> `a (2).jpg` -> `a (3).jpg` until the name is free in `dir`. */
export function uniqueName(dir: string, name: string): string {
  const taken = (n: string) => { try { fs.lstatSync(path.join(dir, n)); return true; } catch { return false; } };
  if (!taken(name)) return name;
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let i = 2; ; i++) if (!taken(`${base} (${i})${ext}`)) return `${base} (${i})${ext}`;
}
