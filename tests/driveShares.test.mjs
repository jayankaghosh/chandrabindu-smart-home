import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const x = await import("../lib/driveShares.ts");
const idx = await import("../lib/driveIndex.ts");

const users = ["admin", "joy", "mum"];
const joy = { username: "joy", role: "user" };
const mum = { username: "mum", role: "user" };
const admin = { username: "admin", role: "admin" };
const e = (p) => {
  const name = p.split("/").pop();
  const parent = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
  const kind = name.endsWith(".mp4") ? "video" : name.endsWith(".jpg") ? "image" : "folder";
  return { path: p, name, parent, owner: users.includes(p.split("/")[0]) ? p.split("/")[0] : "house", kind, size: 1, mtime: 1 };
};
const all = [
  "joy", "joy/A", "joy/A/b", "joy/A/b/c.mp4", "joy/Photos", "joy/Photos/Trip", "joy/Photos/Trip/beach.jpg",
  "joy/Photos/private.jpg", "joy/secret.mp4", "mum", "Movies", "Movies/Dune.mp4",
].map(e);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drive-shares-"));
process.chdir(tmp);
const store = path.join(tmp, "data", "driveShares.json");
const reset = (shared) => {
  fs.mkdirSync(path.dirname(store), { recursive: true });
  fs.writeFileSync(store, JSON.stringify({ shared }));
};

test("private by default, admin sees all, house visible to all", () => {
  const none = new Set();
  assert.equal(x.canSee("joy/secret.mp4", mum, users, none), false);
  assert.equal(x.canSee("joy", mum, users, none), false);
  assert.equal(x.canSee("joy/secret.mp4", joy, users, none), true);
  assert.equal(x.canSee("joy/secret.mp4", admin, users, none), true);
  assert.equal(x.canSee("Movies/Dune.mp4", mum, users, none), true);
  assert.equal(x.canSee("", mum, users, none), true);
});

test("a shared folder shares everything inside it", () => {
  const s = new Set(["joy/A"]);
  assert.equal(x.canSee("joy/A/b/c.mp4", mum, users, s), true);
  assert.equal(x.sharedVia("joy/A/b/c.mp4", s), "joy/A");
  assert.equal(x.sharedVia("joy/A", s), "joy/A");
  assert.equal(x.sharedVia("joy/Ab", s), null);
  assert.deepEqual(x.shareInfo("joy/A/b", users, s), { shared: true, sharedVia: "joy/A" });
  assert.deepEqual(x.shareInfo("joy/A", users, s), { shared: true });
  assert.deepEqual(x.shareInfo("joy/secret.mp4", users, s), { shared: false });
  assert.deepEqual(x.shareInfo("Movies", users, s), { shared: false });
});

test("a hidden folder above shared items lists only the shared roots, flattened", () => {
  const s = new Set(["joy/Photos/Trip"]);
  const roots = (p) => x.visibleRootsUnder(p, all, mum, users, s).map((r) => r.path);
  assert.deepEqual(roots("joy"), ["joy/Photos/Trip"]);
  assert.deepEqual(roots("joy/Photos"), ["joy/Photos/Trip"]);
  assert.deepEqual(x.visibleRootsUnder("joy", all, mum, users, new Set()), []);
});

test("search and kind listings never return a private item to someone else", () => {
  const s = new Set(["joy/Photos/Trip"]);
  const visible = (en) => x.canSee(en.path, mum, users, s);
  const q = (text, kind) => idx.searchEntries(all, text, { scope: "shared", user: "mum", kind, visible }).map((r) => r.path);
  assert.deepEqual(q("secret"), []);
  assert.deepEqual(q("private"), []);
  assert.deepEqual(q("", "video").sort(), ["Movies/Dune.mp4"]);
  assert.deepEqual(q("", "image"), ["joy/Photos/Trip/beach.jpg"]);
  assert.deepEqual(idx.listEntries(all, "joy/Photos", { sort: "name", order: "asc", visible }).map((r) => r.path), ["joy/Photos/Trip"]);
});

test("rename rewrites stored paths, delete drops them", () => {
  reset(["joy/Photos/Trip", "joy/Photos/Trip/x.jpg", "joy/PhotosOld"]);
  x.renameShares("joy/Photos", "joy/Pics");
  assert.deepEqual([...x.loadShares()].sort(), ["joy/Pics/Trip", "joy/Pics/Trip/x.jpg", "joy/PhotosOld"].sort());
  x.dropShares("joy/Pics");
  assert.deepEqual([...x.loadShares()], ["joy/PhotosOld"]);
});

test("share writes merge with what is on disk", () => {
  reset(["joy/A"]);
  x.setShared("joy/B", true);
  x.setShared("mum/C", true);
  x.setShared("joy/A", false);
  assert.deepEqual([...x.loadShares()].sort(), ["joy/B", "mum/C"]);
  assert.deepEqual(fs.readdirSync(path.dirname(store)), ["driveShares.json"]);
});

test("missing or corrupt store means nothing shared", () => {
  fs.rmSync(store, { force: true });
  assert.equal(x.loadShares().size, 0);
  fs.writeFileSync(store, "{not json");
  assert.equal(x.loadShares().size, 0);
  fs.writeFileSync(store, JSON.stringify({ shared: "joy" }));
  assert.equal(x.loadShares().size, 0);
  assert.equal(x.loadShares(path.join(tmp, "nowhere")).size, 0);
});

test("share refusals", () => {
  const s = new Set(["joy/A"]);
  const r = (rel, on, who) => x.shareRefusal(rel, on, who, users, s);
  assert.deepEqual(r("joy/A/b", false, joy), { status: 409, error: "Shared by folder A" });
  assert.deepEqual(r("joy/A/b", false, admin), { status: 409, error: "Shared by folder A" });
  assert.equal(r("joy", true, joy).status, 400);
  assert.equal(r("joy", true, admin).status, 400);
  assert.deepEqual(r("Movies", true, admin), { status: 400, error: "House folders are always visible" });
  assert.equal(r("", true, admin).status, 400);
  assert.equal(r("joy/secret.mp4", true, mum).status, 404);
  assert.equal(r("joy/A/b", true, mum).status, 404);
  assert.equal(r("joy/secret.mp4", true, joy), null);
  assert.equal(r("joy/A", false, joy), null);
  assert.equal(r("joy/secret.mp4", true, admin), null);
});
