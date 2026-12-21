import test from "node:test";
import assert from "node:assert/strict";
import { ShareRelay } from "../lib/shareRelay.ts";

const b = (...x) => new Uint8Array(x);

test("put then get returns the same bytes", async () => {
  const r = new ShareRelay({ waitMs: 50 });
  assert.deepEqual(await r.put("a>b", "file00000001", 0, b(1, 2, 3)), { ok: true });
  assert.deepEqual(await r.get("a>b", "file00000001", 0), b(1, 2, 3));
});

test("out of order seq", async () => {
  const r = new ShareRelay({ waitMs: 50 });
  await r.put("a>b", "file00000001", 0, b(1));
  assert.deepEqual(await r.put("a>b", "file00000001", 2, b(1)), { error: "seq", expected: 1 });
});

test("full file waits, then full or ok", async () => {
  const r = new ShareRelay({ waitMs: 60, maxPerFile: 2 });
  await r.put("a>b", "file00000001", 0, b(1));
  await r.put("a>b", "file00000001", 1, b(2));
  const t0 = Date.now();
  assert.deepEqual(await r.put("a>b", "file00000001", 2, b(3)), { error: "full" });
  assert.ok(Date.now() - t0 >= 50);
  const p = r.put("a>b", "file00000001", 2, b(3));
  assert.deepEqual(await r.get("a>b", "file00000001", 1), b(2));
  assert.deepEqual(await p, { ok: true });
  assert.deepEqual(await r.get("a>b", "file00000001", 2), b(3));
});

test("get waits for a piece", async () => {
  const r = new ShareRelay({ waitMs: 40 });
  assert.equal(await r.get("a>b", "file00000001", 0), null);
  const p = r.get("a>b", "file00000001", 0);
  await r.put("a>b", "file00000001", 0, b(9));
  assert.deepEqual(await p, b(9));
});

test("drop makes the file gone", async () => {
  const r = new ShareRelay({ waitMs: 40 });
  await r.put("a>b", "file00000001", 0, b(1));
  const waiting = r.get("a>b", "file00000002", 0);
  r.drop("a>b", "file00000001");
  assert.equal(await r.get("a>b", "file00000001", 0), "gone");
  assert.deepEqual(await r.put("a>b", "file00000001", 1, b(1)), { error: "gone" });
  r.drop("a>b");
  assert.equal(await waiting, "gone");
});

test("total limit", async () => {
  const r = new ShareRelay({ waitMs: 40, maxTotal: 4 });
  assert.deepEqual(await r.put("a>b", "file00000001", 0, b(1, 2, 3)), { ok: true });
  assert.deepEqual(await r.put("c>d", "file00000001", 0, b(1, 2)), { error: "busy" });
});

test("re-pairing after a close works", async () => {
  const r = new ShareRelay({ waitMs: 40 });
  await r.put("a>b", "file00000001", 0, b(1));
  r.drop("a>b", "file00000002");
  r.drop("a>b");
  assert.equal(r["cancelled"].size, 0);
  assert.deepEqual(await r.put("a>b", "file00000001", 0, b(7)), { ok: true });
  assert.deepEqual(await r.get("a>b", "file00000001", 0), b(7));
  assert.deepEqual(await r.put("a>b", "file00000002", 0, b(8)), { ok: true });
});

test("cancel marks are validated and bounded per pair", () => {
  const r = new ShareRelay({ waitMs: 40 });
  r.drop("a>b", "x".repeat(60000));
  r.drop("a>b", "short");
  assert.equal(r["cancelled"].size, 0);
  for (let i = 0; i < 5000; i++) r.drop("a>b", String(i).padStart(12, "0"));
  assert.ok(r["cancelled"].get("a>b").size <= 256);
});

test("a duplicate seq parked on a full file is refused and total stays right", async () => {
  const r = new ShareRelay({ waitMs: 200, maxPerFile: 2 });
  await r.put("a>b", "file00000001", 0, b(1));
  await r.put("a>b", "file00000001", 1, b(1));
  const p1 = r.put("a>b", "file00000001", 2, b(2, 2));
  const p2 = r.put("a>b", "file00000001", 2, b(3, 3, 3));
  assert.deepEqual(await r.get("a>b", "file00000001", 2), b(2, 2));
  assert.deepEqual(await p1, { ok: true });
  assert.deepEqual(await p2, { error: "full" });
  assert.equal(r["total"], 2);
  r.drop("a>b");
  assert.equal(r["total"], 0);
});

test("a finished file frees its last piece", async () => {
  const r = new ShareRelay({ waitMs: 40 });
  await r.put("a>b", "file00000001", 0, b(1, 2));
  await r.get("a>b", "file00000001", 0);
  r.drop("a>b", "file00000001");
  assert.equal(r["total"], 0);
  assert.equal(r["files"].size, 0);
});

test("a get for a file nobody sent leaves nothing behind", async () => {
  const r = new ShareRelay({ waitMs: 20 });
  for (let i = 0; i < 50; i++) assert.equal(await r.get("p", `abcdefghij${String(i).padStart(2, "0")}`, 0), null);
  assert.equal(r["files"].size, 0);
});

// A body that is only read when the relay asks for it, so tests can see whether it was read.
const lazy = (bytes, len = bytes.length) => {
  const body = { len, reads: 0, read: async () => (body.reads++, bytes) };
  return body;
};

test("a second PUT for a seq already in progress is refused before its body is read", async () => {
  const r = new ShareRelay({ waitMs: 200, maxPerFile: 1 });
  await r.put("a>b", "file00000001", 0, b(1));
  const first = lazy(b(2, 2));
  const p1 = r.put("a>b", "file00000001", 1, first);
  const second = lazy(b(3, 3, 3));
  assert.deepEqual(await r.put("a>b", "file00000001", 1, second), { error: "full" });
  assert.equal(second.reads, 0);
  assert.deepEqual(await r.get("a>b", "file00000001", 1), b(2, 2));
  assert.deepEqual(await p1, { ok: true });
  assert.equal(r["total"], 2);
});

test("a waiting PUT counts its length against the total before its body is read", async () => {
  const r = new ShareRelay({ waitMs: 200, maxPerFile: 1, maxTotal: 10 });
  await r.put("a>b", "file00000001", 0, b(1));
  const parked = lazy(new Uint8Array(6));
  const p1 = r.put("a>b", "file00000001", 1, parked);
  const other = lazy(new Uint8Array(6));
  assert.deepEqual(await r.put("c>d", "file00000001", 0, other), { error: "busy" });
  assert.equal(other.reads, 0);
  r.drop("a>b");
  assert.deepEqual(await p1, { error: "gone" });
  assert.equal(parked.reads, 0);
  assert.equal(r["total"], 0);
});

test("a wrong seq or a full queue is answered without reading the body", async () => {
  const r = new ShareRelay({ waitMs: 30, maxPerFile: 1 });
  await r.put("a>b", "file00000001", 0, b(1));
  const late = lazy(b(1));
  assert.deepEqual(await r.put("a>b", "file00000001", 5, late), { error: "seq", expected: 1 });
  const full = lazy(b(1));
  assert.deepEqual(await r.put("a>b", "file00000001", 1, full), { error: "full" });
  assert.equal(late.reads + full.reads, 0);
});

test("a body over its reserved length, or a failed read, frees the reservation", async () => {
  const r = new ShareRelay({ waitMs: 30 });
  assert.deepEqual(await r.put("a>b", "file00000001", 0, { len: 4, read: async () => null }), { error: "tooBig" });
  await assert.rejects(r.put("a>b", "file00000001", 0, { len: 4, read: async () => { throw new Error("aborted"); } }));
  assert.equal(r["total"], 0);
  // A body without Content-Length reserves the 1 MiB cap and settles to its real size.
  assert.deepEqual(await r.put("a>b", "file00000001", 0, lazy(b(1, 2), 1048576)), { ok: true });
  assert.equal(r["total"], 2);
});

test("readCapped stops past the cap and copies a short body", async () => {
  const { readCapped } = await import("../lib/shareRelay.ts");
  const stream = (...chunks) => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(x); c.close(); } });
  assert.deepEqual(await readCapped(stream(b(1, 2), b(3)), 4), b(1, 2, 3));
  assert.equal((await readCapped(stream(b(1, 2), b(3)), 4)).buffer.byteLength, 3);
  assert.equal(await readCapped(stream(b(1, 2), b(3, 4, 5)), 4), null);
  assert.equal(await readCapped(null, 4), null);
});
