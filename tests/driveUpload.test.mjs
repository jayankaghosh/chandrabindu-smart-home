import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hooks, startUpload, uploadStatus, appendChunk, cleanStale, CHUNK_SIZE } from "../lib/driveUpload.ts";

const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), "drv-up-"));
const bytes = (n, seed = 0) => Uint8Array.from({ length: n }, (_, i) => (i + seed) % 251);
const body = (u8) => new ReadableStream({ start(c) { c.enqueue(u8); c.close(); } });
const err = async (p) => { try { await p; } catch (e) { return e; } assert.fail("did not throw"); };

test("chunk size constant", () => assert.equal(CHUNK_SIZE, 32 * 1024 * 1024));

test("70 bytes in 3 chunks of 32 assemble the file", async () => {
  const root = mk();
  const data = bytes(70);
  const s = startUpload(root, { dir: "joy", name: "a.bin", size: 70, user: "joy", chunkSize: 32 });
  assert.equal(s.chunkSize, 32);
  assert.equal(s.offset, 0);
  let r;
  for (let o = 0; o < 70; o += 32) r = await appendChunk(root, s.uploadId, o, body(data.slice(o, o + 32)), "joy");
  assert.equal(r.done, true);
  assert.equal(r.size, 70);
  assert.deepEqual(fs.readFileSync(path.join(root, "joy", "a.bin")), Buffer.from(data));
  assert.equal(uploadStatus(root, s.uploadId), null);
  assert.deepEqual(fs.readdirSync(path.join(root, ".uploads")), []);
});

test("resume reports offset; wrong offset is 409 with the real one", async () => {
  const root = mk();
  const s = startUpload(root, { dir: "", name: "a.bin", size: 70, user: "joy", chunkSize: 32 });
  await appendChunk(root, s.uploadId, 0, body(bytes(32)), "joy");
  assert.deepEqual(uploadStatus(root, s.uploadId), { offset: 32, size: 70 });
  const e = await err(appendChunk(root, s.uploadId, 0, body(bytes(32)), "joy"));
  assert.equal(e.status, 409);
  assert.equal(e.offset, 32);
});

test("same name twice gets a unique name", async () => {
  const root = mk();
  for (let i = 0; i < 2; i++) {
    const s = startUpload(root, { dir: "joy", name: "photo.jpg", size: 3, user: "joy" });
    await appendChunk(root, s.uploadId, 0, body(bytes(3, i)), "joy");
  }
  assert.deepEqual(fs.readdirSync(path.join(root, "joy")).sort(), ["photo (2).jpg", "photo.jpg"]);
});

test("another user gets 403, too much data gets 413 and leaves the partial intact", async () => {
  const root = mk();
  const s = startUpload(root, { dir: "joy", name: "a.bin", size: 10, user: "joy" });
  assert.equal((await err(appendChunk(root, s.uploadId, 0, body(bytes(5)), "eve"))).status, 403);
  assert.equal((await err(appendChunk(root, s.uploadId, 0, body(bytes(11)), "joy"))).status, 413);
  assert.deepEqual(uploadStatus(root, s.uploadId), { offset: 0, size: 10 });
});

test("zero-byte file finishes with one empty append", async () => {
  const root = mk();
  const s = startUpload(root, { dir: "joy", name: "e.txt", size: 0, user: "joy" });
  const r = await appendChunk(root, s.uploadId, 0, body(new Uint8Array(0)), "joy");
  assert.equal(r.done, true);
  assert.equal(fs.statSync(path.join(root, "joy", "e.txt")).size, 0);
});

test("bad names, bad dirs and unknown ids", async () => {
  const root = mk();
  for (const name of ["", ".", "..", "a/b", "a\\b", ".uploads", ".hidden", "a\0b"])
    assert.throws(() => startUpload(root, { dir: "", name, size: 1, user: "joy" }), (e) => e.status === 400, name);
  assert.throws(() => startUpload(root, { dir: "../x", name: "a", size: 1, user: "joy" }), (e) => e.status === 400);
  assert.throws(() => startUpload(root, { dir: "", name: "a", size: -1, user: "joy" }), (e) => e.status === 400);
  assert.equal(uploadStatus(root, "nope"), null);
  assert.equal((await err(appendChunk(root, "../../etc", 0, body(bytes(1)), "joy"))).status, 404);
});

test("cleanStale removes idle partials only", async () => {
  const root = mk();
  const s = startUpload(root, { dir: "", name: "a.bin", size: 10, user: "joy" });
  await appendChunk(root, s.uploadId, 0, body(bytes(4)), "joy");
  const m = Math.max(...fs.readdirSync(path.join(root, ".uploads")).map((f) => fs.statSync(path.join(root, ".uploads", f)).mtimeMs));
  assert.equal(cleanStale(root, m + 23 * 3600e3), 0);
  assert.equal(cleanStale(root, m + 25 * 3600e3), 1);
  assert.deepEqual(fs.readdirSync(path.join(root, ".uploads")), []);
  assert.equal(uploadStatus(root, s.uploadId), null);
});

test("finalises by copy when hard links are not supported", async () => {
  const root = mk();
  const orig = hooks.link;
  hooks.link = () => { throw Object.assign(new Error("nope"), { code: "EPERM" }); };
  try {
    for (let i = 0; i < 2; i++) {
      const s = startUpload(root, { dir: "joy", name: "a.bin", size: 3, user: "joy" });
      await appendChunk(root, s.uploadId, 0, body(bytes(3, i)), "joy");
    }
  } finally { hooks.link = orig; }
  assert.deepEqual(fs.readdirSync(path.join(root, "joy")).sort(), ["a (2).bin", "a.bin"]);
  assert.deepEqual(fs.readFileSync(path.join(root, "joy", "a (2).bin")), Buffer.from(bytes(3, 1)));
  assert.deepEqual(fs.readdirSync(path.join(root, ".uploads")), []);
});

test("an overlapping append on the same upload is refused", async () => {
  const root = mk();
  const s = startUpload(root, { dir: "", name: "a.bin", size: 10, user: "joy", chunkSize: 5 });
  let release;
  const gate = new Promise((r) => (release = r));
  const slow = (async function* () { yield bytes(2); await gate; yield bytes(3, 2); })();
  const first = appendChunk(root, s.uploadId, 0, slow, "joy");
  await new Promise((r) => setTimeout(r, 30));
  const e = await err(appendChunk(root, s.uploadId, 2, body(bytes(3)), "joy"));
  assert.equal(e.status, 409);
  assert.equal(e.message, "Upload busy");
  release();
  assert.deepEqual(await first, { offset: 5, done: false });
  assert.deepEqual(fs.readFileSync(path.join(root, ".uploads", s.uploadId + ".part")), Buffer.from([...bytes(2), ...bytes(3, 2)]));
});

test("a missing partial is 404", async () => {
  const root = mk();
  const s = startUpload(root, { dir: "", name: "a.bin", size: 3, user: "joy" });
  fs.rmSync(path.join(root, ".uploads", s.uploadId + ".part"));
  assert.equal((await err(appendChunk(root, s.uploadId, 0, body(bytes(3)), "joy"))).status, 404);
});

test("status is only visible to the user who started the upload", () => {
  const root = mk();
  const s = startUpload(root, { dir: "joy", name: "a.bin", size: 10, user: "joy" });
  assert.deepEqual(uploadStatus(root, s.uploadId, "joy"), { offset: 0, size: 10 });
  assert.equal(uploadStatus(root, s.uploadId, "mia"), null);
});

test("without hard links the finish renames into a reserved name and never copies", async () => {
  const root = mk();
  fs.mkdirSync(path.join(root, "joy"));
  fs.writeFileSync(path.join(root, "joy", "a.bin"), "theirs");
  const orig = { link: hooks.link, copy: fs.copyFileSync };
  hooks.link = () => { throw Object.assign(new Error("nope"), { code: "EPERM" }); };
  fs.copyFileSync = () => { throw new Error("copied on the request thread"); };
  try {
    const s = startUpload(root, { dir: "joy", name: "a.bin", size: 3, user: "joy" });
    const r = await appendChunk(root, s.uploadId, 0, body(bytes(3, 7)), "joy");
    assert.equal(r.path, "joy/a (2).bin");
  } finally { hooks.link = orig.link; fs.copyFileSync = orig.copy; }
  assert.equal(fs.readFileSync(path.join(root, "joy", "a.bin"), "utf8"), "theirs");
  assert.deepEqual(fs.readFileSync(path.join(root, "joy", "a (2).bin")), Buffer.from(bytes(3, 7)));
  assert.deepEqual(fs.readdirSync(path.join(root, ".uploads")), []);
});

test("an upload never fills the disk: refused at the start, or midway if the space went", async (t) => {
  const root = mk(), GB = 1024 ** 3, was = hooks.free;
  t.after(() => { hooks.free = was; });
  const start = () => startUpload(root, { dir: "joy", name: "a.bin", size: 10, user: "joy", chunkSize: 5 });
  hooks.free = () => 5 * GB + 9;
  assert.match((await err((async () => start())())).message, /enough space/);
  hooks.free = () => 5 * GB + 10;
  const s = start();
  await appendChunk(root, s.uploadId, 0, body(bytes(5)), "joy");
  hooks.free = () => 5 * GB + 4;
  assert.match((await err(appendChunk(root, s.uploadId, 5, body(bytes(5)), "joy"))).message, /enough space/);
  assert.equal(uploadStatus(root, s.uploadId, "joy").offset, 5);
});
