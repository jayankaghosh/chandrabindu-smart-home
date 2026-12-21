import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../components/share/shareProtocol.ts";

const later = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));

test("serial keeps relay signals in order", async () => {
  const run = P.serial();
  const seen = [];
  // relay is slow, the offer behind it is fast: the offer must still go second
  const a = run(async () => { await later(30); seen.push("relay"); });
  const b = run(async () => { seen.push("ctl offer"); });
  await Promise.all([a, b]);
  assert.deepEqual(seen, ["relay", "ctl offer"]);
  // a failed step does not stop the queue
  const c = run(async () => { throw new Error("x"); });
  const d = run(async () => seen.push("next"));
  await c.catch(() => {});
  await d;
  assert.equal(seen.at(-1), "next");
});

test("relay switch resumes accepted files", () => {
  const rows = [
    { id: "a", dir: "receive", status: "active" },
    { id: "b", dir: "receive", status: "active", relayStarted: true },
    { id: "c", dir: "receive", status: "warn" },
    { id: "d", dir: "receive", status: "done" },
    { id: "e", dir: "send", status: "active" },
  ];
  assert.deepEqual(P.relayResumes(rows).map((r) => r.id), ["a"]);
});

test("close goes ctl close, then bye, then the connection", async () => {
  const seen = [];
  const done = P.closeSequence({
    sendClose: () => { seen.push("close"); return later(10); },
    bye: async () => { await later(20); seen.push("bye"); },
    closePc: () => seen.push("pc"),
  });
  // close goes out before anything else, synchronously
  assert.deepEqual(seen, ["close"]);
  await done;
  assert.deepEqual(seen, ["close", "bye", "pc"]);
  // a failing bye still closes the connection
  const seen2 = [];
  await P.closeSequence({ sendClose: () => {}, bye: async () => { throw new Error("x"); }, closePc: () => seen2.push("pc") });
  assert.deepEqual(seen2, ["pc"]);
});

test("long extension never breaks the 200 cap", () => {
  const n = P.cleanFileName("a." + "x".repeat(300), new Set());
  assert.ok(n.length <= 200);
});
