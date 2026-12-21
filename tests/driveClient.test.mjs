// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { uploadFile, DriveError, UNCONFIRMED, lanLink, parseDriveLink } from "../components/drive/driveApi.ts";

const file = (size) => ({ name: "a.bin", size, slice: (a, b) => ({ a, b }) });
const io = (over = {}) => ({
  start: async () => ({ uploadId: "id", chunkSize: 10, offset: 0 }),
  putChunk: async (_id, offset) => ({ done: offset + 10 >= 25, offset: offset + 10 }),
  status: async () => ({ offset: 0 }),
  sleep: async () => {},
  ...over,
});

test("uploads in chunks until done", async () => {
  const offsets = [];
  await uploadFile(file(25), "me", () => {}, new AbortController().signal, io({
    putChunk: async (_i, o) => { offsets.push(o); return { done: o + 10 >= 25, offset: o + 10 }; },
  }));
  assert.deepEqual(offsets, [0, 10, 20]);
});

test("a 409 resumes from the hub's offset", async () => {
  const offsets = [];
  let first = true;
  await uploadFile(file(25), "me", () => {}, new AbortController().signal, io({
    putChunk: async (_i, o) => {
      offsets.push(o);
      if (o === 10 && first) { first = false; throw new DriveError("Offset mismatch", 409, { offset: 20 }); }
      return { done: o + 10 >= 25, offset: o + 10 };
    },
    status: async () => ({ offset: 20 }),
  }));
  assert.deepEqual(offsets, [0, 10, 20]);
});

test("aborted before a chunk: no chunk is sent", async () => {
  const ctl = new AbortController();
  let sent = 0;
  await assert.rejects(uploadFile(file(25), "me", () => {}, ctl.signal, io({
    start: async () => { ctl.abort(); return { uploadId: "id", chunkSize: 10, offset: 0 }; },
    putChunk: async () => { sent++; return { done: true }; },
  })));
  assert.equal(sent, 0);
});

test("a fatal 4xx is not retried", async () => {
  let n = 0;
  await assert.rejects(uploadFile(file(25), "me", () => {}, new AbortController().signal, io({
    putChunk: async () => { n++; throw new DriveError("You can't change that", 403); },
  })), /can't change/);
  assert.equal(n, 1);
});

test("a 404 from the status check says the upload can't be confirmed", async () => {
  await assert.rejects(uploadFile(file(25), "me", () => {}, new AbortController().signal, io({
    putChunk: async () => { throw new DriveError("Connection lost", 0); },
    status: async () => { throw new DriveError("Unknown upload", 404); },
  })), (e) => e.message === UNCONFIRMED && e.status === 404);
});

test("gives up after three chunk retries", async () => {
  let n = 0;
  await assert.rejects(uploadFile(file(25), "me", () => {}, new AbortController().signal, io({
    putChunk: async () => { n++; throw new DriveError("Connection lost", 0); },
  })));
  assert.equal(n, 4);
});

test("drive links round-trip scope and path", () => {
  const url = lanLink("http://hub.local/", "mine", "joy/Trip & Fun");
  const v = new URL(url).searchParams.get("drive");
  assert.deepEqual(parseDriveLink(v), { scope: "mine", path: "joy/Trip & Fun" });
  assert.equal(parseDriveLink("bogus"), null);
});

test("setShared PUTs the path and flag, and surfaces hub errors", async () => {
  const real = globalThis.fetch;
  try {
    let seen;
    globalThis.fetch = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ path: "joy/a", shared: true }) }; };
    const { setShared } = await import("../components/drive/driveApi.ts");
    assert.deepEqual(await setShared("joy/a", true), { path: "joy/a", shared: true });
    assert.equal(seen.url, "/api/drive/share");
    assert.equal(seen.init.method, "PUT");
    assert.deepEqual(JSON.parse(seen.init.body), { path: "joy/a", shared: true });
    globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: "Nope" }) });
    await assert.rejects(setShared("joy", true), (e) => e instanceof DriveError && e.status === 400 && e.message === "Nope");
  } finally { globalThis.fetch = real; }
});
