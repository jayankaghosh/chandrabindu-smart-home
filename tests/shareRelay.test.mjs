import test from "node:test";
import assert from "node:assert/strict";
import { ShareRelay } from "../lib/shareRelay.ts";

const b = (...x) => new Uint8Array(x);

test("put then get returns the same bytes", async () => {
  const r = new ShareRelay({ waitMs: 50 });
  assert.deepEqual(await r.put("a>b", "f1", 0, b(1, 2, 3)), { ok: true });
  assert.deepEqual(await r.get("a>b", "f1", 0), b(1, 2, 3));
});

test("out of order seq", async () => {
  const r = new ShareRelay({ waitMs: 50 });
  await r.put("a>b", "f1", 0, b(1));
  assert.deepEqual(await r.put("a>b", "f1", 2, b(1)), { error: "seq", expected: 1 });
});

test("full file waits, then full or ok", async () => {
  const r = new ShareRelay({ waitMs: 60, maxPerFile: 2 });
  await r.put("a>b", "f1", 0, b(1));
  await r.put("a>b", "f1", 1, b(2));
  const t0 = Date.now();
  assert.deepEqual(await r.put("a>b", "f1", 2, b(3)), { error: "full" });
  assert.ok(Date.now() - t0 >= 50);
  const p = r.put("a>b", "f1", 2, b(3));
  assert.deepEqual(await r.get("a>b", "f1", 1), b(2));
  assert.deepEqual(await p, { ok: true });
  assert.deepEqual(await r.get("a>b", "f1", 2), b(3));
});

test("get waits for a piece", async () => {
  const r = new ShareRelay({ waitMs: 40 });
  assert.equal(await r.get("a>b", "f1", 0), null);
  const p = r.get("a>b", "f1", 0);
  await r.put("a>b", "f1", 0, b(9));
  assert.deepEqual(await p, b(9));
});

test("drop makes the file gone", async () => {
  const r = new ShareRelay({ waitMs: 40 });
  await r.put("a>b", "f1", 0, b(1));
  const waiting = r.get("a>b", "f2", 0);
  r.drop("a>b", "f1");
  assert.equal(await r.get("a>b", "f1", 0), "gone");
  assert.deepEqual(await r.put("a>b", "f1", 1, b(1)), { error: "gone" });
  r.drop("a>b");
  assert.equal(await waiting, "gone");
  assert.deepEqual(await r.put("a>b", "f3", 0, b(1)), { error: "gone" });
});

test("total limit", async () => {
  const r = new ShareRelay({ waitMs: 40, maxTotal: 4 });
  assert.deepEqual(await r.put("a>b", "f1", 0, b(1, 2, 3)), { ok: true });
  assert.deepEqual(await r.put("c>d", "f1", 0, b(1, 2)), { error: "busy" });
});
