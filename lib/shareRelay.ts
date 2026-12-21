// The slow fallback for Nearby Share: 1 MiB pieces held in memory only until the receiver
// asks for the next one. Nothing touches the disk.

type PutResult = { ok: true } | { error: "seq"; expected: number } | { error: "full" } | { error: "busy" } | { error: "gone" };

type Entry = { next: number; pieces: Map<number, Uint8Array>; waiters: Set<() => void> };

export class ShareRelay {
  private files = new Map<string, Entry>();
  // shortcut: dropped keys are kept for the life of the process (peer ids are random, so a
  // few short strings per transfer); prune them if the hub ever runs for years without restart.
  private gone = new Set<string>();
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
    return this.gone.has(pair) || this.gone.has(`${pair}|${file}`);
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

  async put(pair: string, file: string, seq: number, bytes: Uint8Array): Promise<PutResult> {
    if (this.isGone(pair, file)) return { error: "gone" };
    const e = this.entry(pair, file);
    if (seq !== e.next) return { error: "seq", expected: e.next };
    const deadline = Date.now() + this.waitMs;
    while (e.pieces.size >= this.maxPerFile) {
      const left = deadline - Date.now();
      if (left <= 0) return { error: "full" };
      await this.wait(e, left);
      if (this.isGone(pair, file)) return { error: "gone" };
    }
    if (this.total + bytes.length > this.maxTotal) return { error: "busy" };
    e.pieces.set(seq, bytes);
    e.next++;
    this.total += bytes.length;
    this.wake(e);
    return { ok: true };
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
      if (left <= 0) return null;
      await this.wait(e, left);
      if (this.isGone(pair, file)) return "gone";
    }
    return e.pieces.get(seq)!;
  }

  drop(pair: string, file?: string) {
    this.gone.add(file === undefined ? pair : `${pair}|${file}`);
    for (const [key, e] of this.files) {
      if (file === undefined ? !key.startsWith(`${pair}|`) : key !== `${pair}|${file}`) continue;
      for (const b of e.pieces.values()) this.total -= b.length;
      e.pieces.clear();
      this.files.delete(key);
      this.wake(e);
    }
  }
}

type Share = { relay?: ShareRelay; presence?: unknown };

export function shareRelay(): ShareRelay {
  const g = globalThis as unknown as { __share?: Share };
  g.__share ??= {};
  return (g.__share.relay ??= new ShareRelay());
}
