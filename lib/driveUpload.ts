import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cleanRel, resolveInRoot, uniqueName, DrivePathError } from "./drivePaths.ts";

export const CHUNK_SIZE = 32 * 1024 * 1024;

export class UploadError extends Error {
  status: 400 | 403 | 404 | 409 | 413 | 500;
  offset?: number;
  constructor(message: string, status: UploadError["status"], offset?: number) {
    super(message);
    this.status = status;
    this.offset = offset;
  }
}

type Meta = { user: string; dir: string; name: string; size: number; chunkSize: number; created: number };

/** Test seams: a filesystem without hard links, and how much room is left. */
export const hooks = {
  link: fs.linkSync as (a: string, b: string) => void,
  free: (dir: string) => { const d = fs.statfsSync(dir); return d.bavail * d.bsize; },
};

/** Kept free for the hub itself: its settings are on the same disk as the films. */
const SPARE = 5 * 1024 ** 3;
// 400 and not 413: the apps try a 413 again.
const needRoom = (root: string, bytes: number) => {
  if (hooks.free(root) - bytes < SPARE) throw new UploadError("There isn't enough space left on the hub", 400);
};

/** Uploads with an append in flight; a second overlapping append would corrupt the file. */
// On globalThis so every route bundle in the server process shares it.
const g = globalThis as unknown as { __shcDriveActive?: Set<string> };
const active = (g.__shcDriveActive ??= new Set<string>());

const ID = /^[0-9a-f-]{36}$/;
const updir = (root: string) => path.join(root, ".uploads");
const metaPath = (root: string, id: string) => path.join(updir(root), `${id}.json`);
const partPath = (root: string, id: string) => path.join(updir(root), `${id}.part`);

function readMeta(root: string, id: string): Meta | null {
  if (!ID.test(id)) return null;
  try { return JSON.parse(fs.readFileSync(metaPath(root, id), "utf8")) as Meta; } catch { return null; }
}

export function startUpload(
  root: string,
  req: { dir: string; name: string; size: number; user: string; chunkSize?: number },
): { uploadId: string; chunkSize: number; offset: 0 } {
  const { name, size } = req;
  if (!name || name === "." || name === ".." || /[/\\\0]/.test(name) || name.startsWith("."))
    throw new UploadError("Bad file name", 400);
  if (!Number.isSafeInteger(size) || size < 0) throw new UploadError("Bad size", 400);
  let dir: string;
  try {
    dir = cleanRel(req.dir);
    resolveInRoot(root, dir, false);
  } catch (e) {
    if (e instanceof DrivePathError) throw new UploadError(e.message, e.status === 404 ? 404 : e.status === 403 ? 403 : 400);
    throw e;
  }
  cleanStale(root, Date.now());
  needRoom(root, size);
  const uploadId = crypto.randomUUID();
  const chunkSize = req.chunkSize ?? CHUNK_SIZE;
  fs.mkdirSync(updir(root), { recursive: true });
  fs.writeFileSync(partPath(root, uploadId), "");
  const meta: Meta = { user: req.user, dir, name, size, chunkSize, created: Date.now() };
  fs.writeFileSync(metaPath(root, uploadId), JSON.stringify(meta));
  return { uploadId, chunkSize, offset: 0 };
}

export function uploadStatus(root: string, id: string, user?: string): { offset: number; size: number } | null {
  const m = readMeta(root, id);
  if (!m || (user !== undefined && m.user !== user)) return null;
  try { return { offset: fs.statSync(partPath(root, id)).size, size: m.size }; } catch { return null; }
}

export async function appendChunk(
  root: string,
  id: string,
  offset: number,
  body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>,
  user: string,
): Promise<{ offset: number; done: false } | { done: true; path: string; size: number }> {
  const m = readMeta(root, id);
  if (!m) throw new UploadError("Unknown upload", 404);
  if (m.user !== user) throw new UploadError("Not your upload", 403);
  const part = partPath(root, id);
  let start: number;
  try { start = fs.statSync(part).size; } catch { throw new UploadError("Unknown upload", 404); }
  if (offset !== start || active.has(id)) throw new UploadError(active.has(id) ? "Upload busy" : "Offset mismatch", 409, start);
  needRoom(root, m.size - start);
  active.add(id);
  try {
    return await append(root, id, m, part, start, body);
  } finally {
    active.delete(id);
  }
}

async function append(
  root: string, id: string, m: Meta, part: string, start: number,
  body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>,
): Promise<{ offset: number; done: false } | { done: true; path: string; size: number }> {
  let at = start;
  const fh = await fs.promises.open(part, "a");
  try {
    for await (const piece of body as AsyncIterable<Uint8Array>) {
      if (at + piece.length > m.size) {
        await fh.truncate(start);
        throw new UploadError("Too much data", 413);
      }
      await fh.write(piece);
      at += piece.length;
    }
  } finally {
    await fh.close();
  }
  if (at < m.size) return { offset: at, done: false };

  // Finalise: the folder may have vanished meanwhile. A hard link (or the "wx" placeholder)
  // never overwrites, so a concurrent finish into the same folder retries with the next free name.
  const dir = resolveInRoot(root, m.dir, false);
  fs.mkdirSync(dir, { recursive: true });
  for (let tries = 0; tries < 100; tries++) {
    const name = uniqueName(dir, m.name);
    const target = path.join(dir, name);
    try {
      try {
        hooks.link(part, target);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") throw e;
        // No hard links here (FAT/exFAT/SMB). Claim the name with an empty file ("wx" never
        // overwrites), then rename the part over our own placeholder: instant, no copy.
        fs.closeSync(fs.openSync(target, "wx"));
        try {
          fs.renameSync(part, target);
        } catch (r) {
          if ((r as NodeJS.ErrnoException).code !== "EXDEV") { fs.rmSync(target, { force: true }); throw r; }
          // The folder is on another mount: copy off the event loop, over our placeholder.
          try {
            await fs.promises.copyFile(part, target);
          } catch (c) {
            fs.rmSync(target, { force: true });
            throw c;
          }
        }
      }
      fs.rmSync(part, { force: true }); // already gone after a rename
      fs.unlinkSync(metaPath(root, id));
      return { done: true, path: [m.dir, name].filter(Boolean).join("/"), size: m.size };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  throw new UploadError("Could not pick a free name", 500);
}

/** Remove uploads untouched for `maxIdleMs`; returns how many. */
export function cleanStale(root: string, now: number, maxIdleMs = 86_400_000): number {
  let files: string[];
  try { files = fs.readdirSync(updir(root)); } catch { return 0; }
  const ids = new Set(files.map((f) => f.replace(/\.(json|part)$/, "")));
  let n = 0;
  for (const id of ids) {
    const last = Math.max(0, ...["json", "part"].map((x) => { try { return fs.statSync(path.join(updir(root), `${id}.${x}`)).mtimeMs; } catch { return 0; } }));
    if (now - last <= maxIdleMs) continue;
    for (const x of ["json", "part"]) fs.rmSync(path.join(updir(root), `${id}.${x}`), { force: true });
    n++;
  }
  return n;
}
