// A small upload queue: a few files at a time, progress per file. Pure (no DOM, no React)
// so node can test it. A failed file is retried up to 3 times with a growing pause, and each
// retry calls upload() again, which starts a NEW upload from zero (chunk-level resume lives
// inside upload()). Errors that retrying can't fix (a 4xx other than 409/413) fail at once.

export type UploadItem = {
  id: string;
  name: string;
  dir: string;
  size: number;
  loaded: number;
  status: "queued" | "uploading" | "done" | "failed" | "cancelled";
  error?: string;
};

type FileLike = { name: string; size: number };
export type UploadFn<F extends FileLike> = (file: F, dir: string, onProgress: (loaded: number) => void, signal: AbortSignal) => Promise<void>;

const RETRIES = 3;
const fatal = (err: unknown) => {
  const s = (err as { status?: number })?.status;
  return typeof s === "number" && s >= 400 && s < 500 && s !== 409 && s !== 413;
};

export function createQueue<F extends FileLike = File>(opts: { concurrency: number; upload: UploadFn<F>; backoffMs?: number }) {
  const backoff = opts.backoffMs ?? 800;
  const list: { item: UploadItem; file: F; ctl: AbortController }[] = [];
  const subs = new Set<(items: UploadItem[]) => void>();
  let running = 0;
  let seq = 0;

  const items = () => list.map((e) => ({ ...e.item }));
  const emit = () => subs.forEach((fn) => fn(items()));

  async function run(e: (typeof list)[number]) {
    e.item.status = "uploading";
    emit();
    for (let attempt = 0; ; attempt++) {
      try {
        await opts.upload(e.file, e.item.dir, (n) => { e.item.loaded = n; emit(); }, e.ctl.signal);
        e.item.loaded = e.item.size;
        e.item.status = "done";
        break;
      } catch (err) {
        if (e.ctl.signal.aborted) { e.item.status = "cancelled"; break; }
        if (attempt >= RETRIES || fatal(err)) {
          e.item.status = "failed";
          e.item.error = err instanceof Error ? err.message : "Upload failed";
          break;
        }
        await new Promise((r) => setTimeout(r, backoff * 2 ** attempt));
        if (e.ctl.signal.aborted) { e.item.status = "cancelled"; break; }
      }
    }
    running--;
    emit();
    pump();
  }

  function pump() {
    while (running < opts.concurrency) {
      const next = list.find((e) => e.item.status === "queued");
      if (!next) return;
      running++;
      void run(next);
    }
  }

  return {
    items,
    add(files: F[], dir: string) {
      for (const file of files) {
        list.push({ file, ctl: new AbortController(), item: { id: `u${++seq}`, name: file.name, dir, size: file.size, loaded: 0, status: "queued" } });
      }
      emit();
      pump();
    },
    cancel(id: string) {
      const e = list.find((x) => x.item.id === id);
      if (!e || e.item.status === "done" || e.item.status === "failed" || e.item.status === "cancelled") return;
      e.ctl.abort();
      if (e.item.status === "queued") { e.item.status = "cancelled"; emit(); }
    },
    /** Forget finished, failed and cancelled files (keeps the tray short). */
    clearFinished() {
      for (let i = list.length - 1; i >= 0; i--) if (!["queued", "uploading"].includes(list[i].item.status)) list.splice(i, 1);
      emit();
    },
    subscribe(fn: (items: UploadItem[]) => void) {
      subs.add(fn);
      return () => { subs.delete(fn); };
    },
  };
}

export type UploadQueue = ReturnType<typeof createQueue<File>>;
