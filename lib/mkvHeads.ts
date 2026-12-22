/**
 * The MP4 headers of MKV films (lib/mkvMp4.ts), kept in data/drive-mp4heads. The name holds the path, size
 * and modified time, so a changed file never matches an old header. An empty file means "can't be shown as MP4".
 */
import crypto from "node:crypto";
import fs from "node:fs";
import type { FileHandle } from "node:fs/promises";
import path from "node:path";
import { driveRoot } from "./drive.ts";
import { walk } from "./driveIndex.ts";
import { mp4Head } from "./mkvMp4.ts";

export const HEAD_WAIT_MS = 20_000;
const CACHE_CAP = 1024 ** 3; // a 2 h film's header is about 8 MB
const VERSION = 1; // raise when mp4Head's output changes

const cacheDir = () => path.join(process.cwd(), "data", "drive-mp4heads");
const sha = (s: string) => crypto.createHash("sha1").update(s).digest("hex");
const headFile = (abs: string, st: fs.Stats) => path.join(cacheDir(), `${sha(abs)}-${sha(`${VERSION}:${st.size}:${st.mtimeMs}`)}`);

/** The stored header for this exact file; `size` 0 means it can't be shown as MP4. Null if it hasn't been scanned. */
export function storedHead(abs: string, st: fs.Stats): { file: string; size: number } | null {
  const file = headFile(abs, st);
  try {
    const { size } = fs.statSync(file);
    const now = new Date();
    fs.utimesSync(file, now, now); // least recently used goes first
    return { file, size };
  } catch {
    return null;
  }
}

/** Keep the newest files up to `cap` bytes. Only called between scans, so any .tmp is left over from a crash. */
export function prune(dir: string, cap: number): void {
  const all = fs.readdirSync(dir).map((n) => {
    const st = fs.statSync(path.join(dir, n));
    return { file: path.join(dir, n), size: st.size, at: n.endsWith(".tmp") ? -1 : st.mtimeMs };
  }).sort((a, b) => b.at - a.at);
  let total = 0;
  for (const f of all) if (f.at < 0 || (total += f.size) > cap) fs.rmSync(f.file, { force: true });
}

async function writeHead(abs: string, st: fs.Stats, wrap = (fh: FileHandle) => fh): Promise<void> {
  if (storedHead(abs, st)) return;
  const same = (s: fs.Stats) => s.size === st.size && s.mtimeMs === st.mtimeMs;
  const fh = await fs.promises.open(abs);
  let head: Buffer | null;
  try {
    if (!same(await fh.stat())) return;
    head = await mp4Head(wrap(fh), st.size);
    if (!same(await fh.stat())) return; // changed while it was read
  } finally {
    await fh.close();
  }
  const dir = cacheDir();
  const out = headFile(abs, st);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(`${out}.tmp`, head ?? "");
  await fs.promises.rename(`${out}.tmp`, out);
  for (const n of fs.readdirSync(dir)) if (n.startsWith(sha(abs)) && n !== path.basename(out)) fs.rmSync(path.join(dir, n), { force: true });
  prune(dir, CACHE_CAP);
}

type Job = { work: () => Promise<void>; waiters: number; done: Promise<void>; finish: () => void };
// On globalThis so every route bundle in the server process shares one queue.
const g = globalThis as unknown as { __shcMkvHeads?: { jobs: Map<string, Job>; busy: boolean } };
const st = (g.__shcMkvHeads ??= { jobs: new Map(), busy: false });

class GaveWay extends Error {}

async function next(): Promise<void> {
  if (st.busy || !st.jobs.size) return;
  const all = [...st.jobs];
  const [key, job] = all.find(([, j]) => j.waiters > 0) ?? all[0];
  st.busy = true;
  try {
    await job.work();
  } catch (e) {
    if (!(e instanceof GaveWay)) console.error("MKV header scan failed", e);
  }
  st.busy = false;
  st.jobs.delete(key);
  job.finish();
  void next();
}

function jobFor(key: string, work: () => Promise<void>): Job {
  let job = st.jobs.get(key);
  if (!job) {
    let finish = () => {};
    const done = new Promise<void>((r) => (finish = r));
    st.jobs.set(key, (job = { work, waiters: 0, done, finish }));
  }
  return job;
}

/**
 * Runs `work` for `key`, one job at a time, shared with anyone already waiting on it. True once it has run;
 * false if the caller left or `waitMs` passed first (the work still gets done, after films someone is waiting for).
 */
export async function headJob(
  key: string, work: () => Promise<void>, { signal, waitMs = HEAD_WAIT_MS }: { signal?: AbortSignal; waitMs?: number } = {},
): Promise<boolean> {
  const job = jobFor(key, work);
  job.waiters++;
  void next();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let leave = () => {};
  const left = new Promise<false>((r) => {
    leave = () => r(false);
    timer = setTimeout(leave, waitMs);
    if (signal?.aborted) leave();
    signal?.addEventListener("abort", leave, { once: true });
  });
  try {
    return await Promise.race([job.done.then(() => true), left]);
  } finally {
    job.waiters--;
    clearTimeout(timer);
    signal?.removeEventListener("abort", leave);
  }
}

/** Can this MKV be served as MP4 now? Scans it first if needed, waiting up to HEAD_WAIT_MS. */
export async function canShowAsMp4(abs: string, st: fs.Stats, signal?: AbortSignal): Promise<boolean> {
  if (!storedHead(abs, st)) await headJob(headFile(abs, st), () => writeHead(abs, st), { signal });
  return !!storedHead(abs, st)?.size;
}

const SETTLED_MS = 10 * 60_000; // a file changed more recently may still be downloading

/** While nobody waits for this film, its scan leaves the disk free half the time and stops for a film someone wants. */
const politely = (key: string) => (fh: FileHandle) => ({
  async read(b: Buffer, offset: number, length: number, position: number) {
    const from = performance.now();
    const r = await fh.read(b, offset, length, position);
    if (!st.jobs.get(key)?.waiters) {
      if ([...st.jobs.values()].some((j) => j.waiters)) throw new GaveWay();
      await new Promise((ok) => setTimeout(ok, performance.now() - from));
    }
    return r;
  },
}) as unknown as FileHandle;

/** Scans every MKV on the drive that has no header yet, newest first: a slow disk takes longer than a player waits. */
export async function prepareFilms(root: string, onDone?: (rel: string) => void): Promise<void> {
  const real = fs.realpathSync(root);
  const films = walk(real, []).filter((e) => /\.mkv$/i.test(e.name) && e.kind !== "folder" && Date.now() - e.mtime > SETTLED_MS);
  for (const e of films.sort((a, b) => b.mtime - a.mtime)) {
    const abs = path.join(real, e.path);
    let now: fs.Stats;
    try { now = fs.statSync(abs); } catch { continue; } // gone since the walk
    const key = headFile(abs, now);
    if (fs.existsSync(key)) continue;
    const job = jobFor(key, () => writeHead(abs, now, politely(key)));
    void next();
    await job.done;
    onDone?.(e.path);
  }
}

/** Keeps films prepared, looking for new ones every 10 minutes. Safe to call again. */
export function startPreparingFilms(): void {
  const once = globalThis as unknown as { __shcMkvPrepare?: boolean };
  if (once.__shcMkvPrepare) return;
  once.__shcMkvPrepare = true;
  const round = async () => {
    const root = driveRoot();
    try {
      if (root && fs.existsSync(root)) await prepareFilms(root);
    } catch (e) {
      console.error("Preparing films failed", e);
    }
    setTimeout(round, 10 * 60_000).unref();
  };
  setTimeout(round, 60_000).unref(); // not at once: a build also loads this
}

/** Bytes `start` to `end` of header + file, as a response body. */
export function mp4Body(head: { file: string; size: number }, abs: string, st: fs.Stats, start: number, end: number): ReadableStream<Uint8Array> {
  // Not Readable.toWeb: that throws uncaught in Node when a player hangs up mid-chunk, which every jump does.
  const bytes = mp4Bytes(head, abs, st, start, end);
  return new ReadableStream({
    async pull(c) {
      const { value, done } = await bytes.next();
      if (done) c.close();
      else c.enqueue(value);
    },
    async cancel() { await bytes.return(undefined); }, // closes the file
  }, { highWaterMark: 0 }); // nothing is opened until the body is read, and a HEAD request never reads it
}

/** Opened only when read; a file replaced since `st` ends the stream with an error. */
async function* mp4Bytes(head: { file: string; size: number }, abs: string, st: fs.Stats, start: number, end: number): AsyncGenerator<Buffer> {
  if (start < head.size) yield* fs.createReadStream(head.file, { start, end: Math.min(end, head.size - 1) });
  if (end < head.size) return;
  const fh = await fs.promises.open(abs);
  try {
    const now = await fh.stat();
    if (now.size !== st.size || now.mtimeMs !== st.mtimeMs) throw new Error("The file changed");
    yield* fh.createReadStream({ start: Math.max(0, start - head.size), end: end - head.size, autoClose: false });
  } finally {
    await fh.close();
  }
}
