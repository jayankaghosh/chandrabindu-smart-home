import test from "node:test";
import assert from "node:assert/strict";
import { THUMB_SLOTS, thumbJob } from "../lib/driveThumbs.ts";

const tick = () => new Promise((r) => setTimeout(r, 5));
/** A fake generator that stays running until released or its signal fires. */
function fake() {
  const runs = [];
  const work = (signal) => new Promise((resolve) => {
    const run = { signal, done: (v) => resolve(v) };
    signal.addEventListener("abort", () => { run.killed = true; resolve(false); });
    runs.push(run);
  });
  return { runs, work };
}

test("the same thumbnail is only made once while in flight", async () => {
  const f = fake();
  const a = thumbJob("k1", f.work);
  const b = thumbJob("k1", f.work);
  await tick();
  assert.equal(f.runs.length, 1);
  f.runs[0].done(true);
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  const c = thumbJob("k1", f.work); // finished jobs are not cached here (the file is)
  await tick();
  assert.equal(f.runs.length, 2);
  f.runs[1].done(true);
  await c;
});

test("at most THUMB_SLOTS run at once; the rest wait their turn", async () => {
  const f = fake();
  const ps = ["a", "b", "c", "d"].map((k) => thumbJob(`lim-${k}`, f.work));
  await tick();
  assert.equal(f.runs.length, THUMB_SLOTS);
  f.runs[0].done(true);
  await tick();
  assert.equal(f.runs.length, THUMB_SLOTS + 1);
  for (const r of f.runs.slice(1)) r.done(true);
  await tick();
  for (const r of f.runs.slice(THUMB_SLOTS + 1)) r.done(true);
  assert.deepEqual(await Promise.all(ps), [true, true, true, true]);
});

test("the work is killed only when every waiter has gone", async () => {
  const f = fake();
  const one = new AbortController();
  const two = new AbortController();
  const a = thumbJob("ab", f.work, one.signal);
  const b = thumbJob("ab", f.work, two.signal);
  await tick();
  one.abort();
  await tick();
  assert.equal(f.runs[0].killed, undefined); // someone still wants it
  two.abort();
  await tick();
  assert.equal(f.runs[0].killed, true);
  assert.deepEqual(await Promise.all([a, b]), [false, false]);
});

test("a queued job whose caller left never starts", async () => {
  const f = fake();
  const busy = Array.from({ length: THUMB_SLOTS }, (_, i) => thumbJob(`busy-${i}`, f.work));
  const gone = new AbortController();
  const q = thumbJob("queued", f.work, gone.signal);
  await tick();
  gone.abort();
  assert.equal(await q, false);
  for (const r of f.runs) r.done(true);
  await Promise.all(busy);
  await tick();
  assert.equal(f.runs.length, THUMB_SLOTS);
});
