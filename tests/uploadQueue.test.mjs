// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { createQueue } from "../components/drive/uploadQueue.ts";

const file = (name, size = 10) => ({ name, size });
const tick = () => new Promise((r) => setTimeout(r, 0));
const statuses = (q) => q.items().map((i) => i.status);

function fake() {
  const calls = [];
  let running = 0;
  let peak = 0;
  const upload = (f, dir, onProgress, signal) =>
    new Promise((resolve, reject) => {
      running++;
      peak = Math.max(peak, running);
      const c = { f, dir, onProgress, signal, resolve: () => { running--; resolve(); }, reject: (e) => { running--; reject(e); } };
      signal.addEventListener("abort", () => c.reject(new Error("aborted")));
      calls.push(c);
    });
  return { calls, upload, peak: () => peak };
}

test("runs at most two files at once and queues the rest", async () => {
  const f = fake();
  const q = createQueue({ concurrency: 2, upload: f.upload, backoffMs: 0 });
  q.add([1, 2, 3, 4, 5].map((n) => file("f" + n)), "me");
  await tick();
  assert.equal(f.calls.length, 2);
  q.add([file("f6"), file("f7")], "me");
  await tick();
  assert.equal(f.calls.length, 2);
  while (f.calls.some((c) => !c.done)) {
    const c = f.calls.find((x) => !x.done);
    if (!c) break;
    c.done = true;
    c.resolve();
    await tick();
  }
  assert.equal(f.calls.length, 7);
  assert.equal(f.peak(), 2);
  assert.ok(statuses(q).every((s) => s === "done"));
});

test("progress is reported per file", async () => {
  const f = fake();
  const q = createQueue({ concurrency: 2, upload: f.upload, backoffMs: 0 });
  const seen = [];
  q.subscribe((items) => seen.push(items[0].loaded));
  q.add([file("a", 100)], "me");
  await tick();
  f.calls[0].onProgress(40);
  assert.equal(q.items()[0].loaded, 40);
  assert.ok(seen.includes(40));
});

test("fails twice then succeeds ends done", async () => {
  let n = 0;
  const q = createQueue({ concurrency: 2, backoffMs: 0, upload: async () => { if (++n <= 2) throw new Error("boom"); } });
  q.add([file("a")], "me");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(statuses(q), ["done"]);
  assert.equal(n, 3);
});

test("fails four times ends failed with the message", async () => {
  let n = 0;
  const q = createQueue({ concurrency: 2, backoffMs: 0, upload: async () => { n++; throw new Error("nope"); } });
  q.add([file("a")], "me");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(statuses(q), ["failed"]);
  assert.equal(q.items()[0].error, "nope");
  assert.equal(n, 4);
});

test("cancel aborts the signal and marks cancelled, without retrying", async () => {
  const f = fake();
  const q = createQueue({ concurrency: 2, upload: f.upload, backoffMs: 0 });
  q.add([file("a"), file("b")], "me");
  await tick();
  q.cancel(q.items()[0].id);
  await tick();
  assert.equal(f.calls[0].signal.aborted, true);
  assert.equal(q.items()[0].status, "cancelled");
  assert.equal(f.calls.length, 2);
});

test("a queued file can be cancelled before it starts", async () => {
  const f = fake();
  const q = createQueue({ concurrency: 1, upload: f.upload, backoffMs: 0 });
  q.add([file("a"), file("b")], "me");
  await tick();
  q.cancel(q.items()[1].id);
  f.calls[0].resolve();
  await tick();
  assert.deepEqual(statuses(q), ["done", "cancelled"]);
  assert.equal(f.calls.length, 1);
});

test("a fatal 4xx fails at once without retrying", async () => {
  let n = 0;
  const q = createQueue({ concurrency: 1, backoffMs: 0, upload: async () => { n++; throw Object.assign(new Error("no"), { status: 403 }); } });
  q.add([file("a")], "me");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(statuses(q), ["failed"]);
  assert.equal(n, 1);
});

test("a 409 is retried", async () => {
  let n = 0;
  const q = createQueue({ concurrency: 1, backoffMs: 0, upload: async () => { if (++n < 2) throw Object.assign(new Error("busy"), { status: 409 }); } });
  q.add([file("a")], "me");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(statuses(q), ["done"]);
});
