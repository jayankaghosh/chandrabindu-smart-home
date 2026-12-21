import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../components/share/shareProtocol.ts";

test("ctl round trip", () => {
  const all = [
    { t: "offer", id: "abcdef123456", name: "a.txt", size: 12, mime: "text/plain" },
    { t: "accept", id: "abcdef123456" },
    { t: "done", id: "abcdef123456" },
    { t: "received", id: "abcdef123456" },
    { t: "cancel", id: "abcdef123456" },
    { t: "close" },
  ];
  for (const m of all) assert.deepEqual(P.parseCtl(P.encodeCtl(m)), m);
  assert.equal(P.parseCtl("{"), null);
  assert.equal(P.parseCtl('{"t":"nope"}'), null);
  assert.equal(P.parseCtl('{"t":"offer","id":"a"}'), null);
  assert.equal(P.parseCtl(JSON.stringify({ t: "accept", id: "x".repeat(5000) })), null);
});

test("file ids", () => {
  assert.match(P.newFileId(), /^[A-Za-z0-9]{12}$/);
});

test("chunking", () => {
  assert.deepEqual(P.sliceRanges(150000, 65536), [[0, 65536], [65536, 131072], [131072, 150000]]);
  assert.deepEqual(P.sliceRanges(0, 65536), []);
});

test("partial file is discarded", () => {
  const a = new P.Incoming(10);
  assert.equal(a.add(6), "ok");
  assert.equal(a.finish(), "short");
  assert.equal(a.add(5), "over");
  const b = new P.Incoming(10);
  b.add(4);
  b.add(6);
  assert.equal(b.finish(), "ok");
});

test("file names", () => {
  assert.equal(P.cleanFileName("../a/b:c.txt", new Set()), "_a_b_c.txt");
  assert.equal(P.cleanFileName(".env", new Set()), "env");
  assert.equal(P.cleanFileName("", new Set()), "file");
  assert.equal(P.cleanFileName("a.jpg", new Set(["a.jpg"])), "a (2).jpg");
  const long = P.cleanFileName("x".repeat(296) + ".mp4", new Set());
  assert.equal(long.length, 200);
  assert.ok(long.endsWith(".mp4"));
  const taken = new Set(["a.jpg", "a (2).jpg"]);
  assert.equal(P.cleanFileName("a.jpg", taken), "a (3).jpg");
});

test("large file warning", () => {
  assert.equal(P.needsBigFileWarning(2147483648), false);
  assert.equal(P.needsBigFileWarning(2147483649), true);
});

test("device", () => {
  assert.equal(P.deviceKind(true, 390), "phone");
  assert.equal(P.deviceKind(true, 820), "tablet");
  assert.equal(P.deviceKind(false, 390), "computer");
});

test("copy", () => {
  assert.equal(P.pendingCopy("Ria (guest)", "busy"), "Ria (guest) is receiving from someone else");
  assert.equal(P.pendingCopy("Ria (guest)", "declined"), "Ria (guest) declined");
  assert.equal(P.pendingCopy("Ria (guest)", "timeout"), "Ria (guest) didn't answer");
});

test("speed", () => {
  let t = 0;
  const s = new P.Speed(() => t);
  s.add(1_000_000);
  t = 1000;
  s.add(1_000_000);
  assert.equal(s.perSecond(), 1_000_000);
  t = 3500;
  assert.equal(s.perSecond(), 0);
});
