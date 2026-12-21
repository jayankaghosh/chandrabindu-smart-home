/**
 * Thumbnail jobs: at most THUMB_SLOTS decoders at once on the hub that also runs the house,
 * one job per thumbnail however many ask, and the job is aborted when every caller has gone.
 */
export const THUMB_SLOTS = 2;

type Job = { p: Promise<boolean>; waiters: number; ac: AbortController };
// On globalThis so every route bundle in the server process shares the same limit.
type State = { jobs: Map<string, Job>; running: number; queue: (() => void)[] };
const g = globalThis as unknown as { __shcThumbs?: State };
const st: State = (g.__shcThumbs ??= { jobs: new Map(), running: 0, queue: [] });

const acquire = (): Promise<void> | void => {
  if (st.running < THUMB_SLOTS) { st.running++; return; }
  return new Promise<void>((r) => st.queue.push(r)); // the slot is handed over by release()
};
const release = () => {
  const next = st.queue.shift();
  if (next) next();
  else st.running--;
};

/** Run `work` for `key` (shared with anyone already waiting on it). Resolves false if `signal` fires first. */
export function thumbJob(key: string, work: (signal: AbortSignal) => Promise<boolean>, signal?: AbortSignal): Promise<boolean> {
  let job = st.jobs.get(key);
  if (!job) {
    const j: Job = { waiters: 0, ac: new AbortController(), p: Promise.resolve(false) };
    j.p = (async () => {
      await acquire();
      try {
        return j.ac.signal.aborted ? false : await work(j.ac.signal);
      } finally {
        release();
        if (st.jobs.get(key) === j) st.jobs.delete(key);
      }
    })();
    st.jobs.set(key, (job = j));
  }
  const j = job;
  j.waiters++;
  if (!signal) return j.p;
  return new Promise<boolean>((resolve, reject) => {
    const leave = () => {
      resolve(false);
      if (--j.waiters > 0) return;
      if (st.jobs.get(key) === j) st.jobs.delete(key);
      j.ac.abort();
    };
    if (signal.aborted) return leave();
    signal.addEventListener("abort", leave, { once: true });
    j.p.then((v) => { signal.removeEventListener("abort", leave); resolve(v); }, reject);
  });
}
