// The slow fallback for Nearby Share: 1 MiB pieces held in memory only until the receiver
// asks for the next one. Nothing touches the disk.

type PutResult = { ok: true } | { error: "seq"; expected: number } | { error: "full" } | { error: "busy" } | { error: "gone" } | { error: "tooBig" };

/** A body read only once its seq, queue room and total are checked; `read` gives null past `len`. */
export type PutBody = { len: number; read: () => Promise<Uint8Array | null> };

type Entry = { next: number; pieces: Map<number, Uint8Array>; waiters: Set<() => void>; putting?: boolean };

const FILE_ID = /^[A-Za-z0-9]{12}$/;
// shortcut: past this many cancelled/finished ids per pair the oldest mark is forgotten, so a
// very late PUT for that file is accepted again; raise it if sessions get that long.
const MAX_MARKS = 256;

export class ShareRelay {
  private files = new Map<string, Entry>();
  // Cancelled or finished file ids per pair, forgotten when the pair closes.
  private cancelled = new Map<string, Set<string>>();
  private total = 0;
  private maxPerFile: number;
  private maxTotal: number;
  private waitMs: number;

  constructor(opts: { maxPerFile?: number; maxTotal?: number; waitMs?: number } = {}) {
    this.maxPerFile = opts.maxPerFile ?? 8;
    this.maxTotal = opts.maxTotal ?? 256 * 1024 * 1024;
    this.waitMs = opts.waitMs ?? 25_000;
  }

  private isGone(pair: string, file: string) {
    return !!this.cancelled.get(pair)?.has(file);
  }

  private entry(pair: string, file: string): Entry {
    const key = `${pair}|${file}`;
    let e = this.files.get(key);
    if (!e) this.files.set(key, (e = { next: 0, pieces: new Map(), waiters: new Set() }));
    return e;
  }

  private wait(e: Entry, ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        e.waiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      e.waiters.add(done);
    });
  }

  private wake(e: Entry) {
    for (const w of [...e.waiters]) w();
  }

  // A dropped entry is no longer in `files`; waiters use that to see the drop.
  private dropped(pair: string, file: string, e: Entry) {
    return this.files.get(`${pair}|${file}`) !== e;
  }

  async put(pair: string, file: string, seq: number, body: Uint8Array | PutBody): Promise<PutResult> {
    const { len, read } = body instanceof Uint8Array ? { len: body.length, read: async () => body } : body;
    if (this.isGone(pair, file)) return { error: "gone" };
    const e = this.entry(pair, file);
    if (seq !== e.next) return { error: "seq", expected: e.next };
    // One upload per file at a time, so parallel PUTs can't each park a body. "full" (429) makes
    // an honest retry of a lost request wait for the first one instead of failing.
    if (e.putting) return { error: "full" };
    if (this.total + len > this.maxTotal) return { error: "busy" };
    // The length is reserved while this PUT waits, so waiting bodies count against the cap.
    e.putting = true;
    this.total += len;
    let held = len;
    try {
      const deadline = Date.now() + this.waitMs;
      while (e.pieces.size >= this.maxPerFile) {
        const left = deadline - Date.now();
        if (left <= 0) return { error: "full" };
        await this.wait(e, left);
        if (this.dropped(pair, file, e)) return { error: "gone" };
      }
      const bytes = await read();
      if (!bytes || bytes.length < 1 || bytes.length > len) return { error: "tooBig" };
      if (this.dropped(pair, file, e)) return { error: "gone" };
      e.pieces.set(seq, bytes);
      e.next++;
      held = len - bytes.length; // the piece itself stays counted until a GET or drop frees it
      this.wake(e);
      return { ok: true };
    } finally {
      this.total -= held;
      e.putting = false;
    }
  }

  async get(pair: string, file: string, seq: number): Promise<Uint8Array | null | "gone"> {
    if (this.isGone(pair, file)) return "gone";
    const e = this.entry(pair, file);
    // Asking for seq means everything below it arrived, so a lost response can still be retried.
    let freed = false;
    for (const [s, b] of e.pieces) {
      if (s < seq) {
        e.pieces.delete(s);
        this.total -= b.length;
        freed = true;
      }
    }
    if (freed) this.wake(e);
    const deadline = Date.now() + this.waitMs;
    while (!e.pieces.has(seq)) {
      const left = deadline - Date.now();
      if (left <= 0) {
        // Nothing was ever sent for it: forget the entry so polling random ids can't pile them up.
        if (e.next === 0 && !e.pieces.size && !e.waiters.size) this.files.delete(`${pair}|${file}`);
        return null;
      }
      await this.wait(e, left);
      if (this.dropped(pair, file, e)) return "gone";
    }
    return e.pieces.get(seq)!;
  }

  /** Without `file` the pair is closed and forgotten, so the same two peers can pair again. */
  drop(pair: string, file?: string) {
    if (file === undefined) this.cancelled.delete(pair);
    else {
      if (!FILE_ID.test(file)) return;
      let marks = this.cancelled.get(pair);
      if (!marks) this.cancelled.set(pair, (marks = new Set()));
      marks.add(file);
      if (marks.size > MAX_MARKS) marks.delete(marks.values().next().value!);
    }
    for (const [key, e] of this.files) {
      if (file === undefined ? !key.startsWith(`${pair}|`) : key !== `${pair}|${file}`) continue;
      for (const b of e.pieces.values()) this.total -= b.length;
      e.pieces.clear();
      this.files.delete(key);
      this.wake(e);
    }
  }
}

// Reads at most `cap` bytes; null if the body is longer. Stops reading as soon as it goes over.
export async function readCapped(body: ReadableStream<Uint8Array> | null, cap: number): Promise<Uint8Array | null> {
  const reader = body?.getReader();
  if (!reader) return null;
  const out = new Uint8Array(cap);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return n === cap ? out : out.slice(0, n); // a copy, so a short piece doesn't pin the 1 MiB buffer
    if (n + value.length > cap) {
      await reader.cancel().catch(() => {});
      return null;
    }
    out.set(value, n);
    n += value.length;
  }
}

type Share = { relay?: ShareRelay; presence?: unknown };

export function shareRelay(): ShareRelay {
  const g = globalThis as unknown as { __share?: Share };
  g.__share ??= {};
  return (g.__share.relay ??= new ShareRelay());
}
