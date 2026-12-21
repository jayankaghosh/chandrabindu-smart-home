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

test("search results carry shared and sharedVia", () => {
  const s = new Set(["joy/Photos/Trip"]);
  const visible = (en) => x.canSee(en.path, mum, users, s);
  const r = x.annotateShares(idx.searchEntries(all, "", { scope: "shared", user: "mum", kind: "image", visible }), users, s);
  assert.deepEqual(r.map((e) => [e.path, e.shared, e.sharedVia]), [["joy/Photos/Trip/beach.jpg", true, "joy/Photos/Trip"]]);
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

test("owners match case-insensitively; share lookups stay exact", async () => {
  const { ownerOf, canWrite } = await import("../lib/drivePaths.ts");
  assert.equal(ownerOf("Joy/secret.mp4", users), "joy");
  assert.equal(ownerOf("JOY", users), "joy");
  assert.equal(canWrite("Joy/x", mum, users), false);
  assert.equal(x.canSee("Joy/secret.mp4", mum, users, new Set()), false);
  assert.equal(x.canSee("Joy/secret.mp4", mum, users, new Set(["joy/secret.mp4"])), false);
  // listing Joy/x for mum: hidden and nothing shared under it -> the route answers 404
  assert.deepEqual(x.visibleRootsUnder("Joy/x", all, mum, users, new Set()), []);
});

test("a full walk drops shares for paths that are gone; a failed walk keeps them", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "drive-prune-"));
  fs.mkdirSync(path.join(root, "joy", "here"), { recursive: true });
  reset(["joy/here", "joy/gone"]);
  idx.invalidate();
  idx.getIndex(path.join(root, "missing"), users);
  assert.deepEqual([...x.loadShares()].sort(), ["joy/gone", "joy/here"]);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "drive-empty-"));
  idx.invalidate();
  idx.getIndex(empty, users); // an unplugged disk reads as an empty mount point
  assert.deepEqual([...x.loadShares()].sort(), ["joy/gone", "joy/here"]);
  idx.invalidate();
  idx.getIndex(root, users);
  assert.deepEqual([...x.loadShares()], ["joy/here"]);
  idx.invalidate();
});

test("a corrupt store is set aside, not overwritten; other read errors fail", () => {
  fs.rmSync(path.dirname(store), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(store), { recursive: true });
  fs.writeFileSync(store, "{oops");
  x.setShared("joy/A", true);
  const names = fs.readdirSync(path.dirname(store));
  const aside = names.find((n) => n.startsWith("driveShares.json.corrupt-"));
  assert.ok(aside);
  assert.equal(fs.readFileSync(path.join(path.dirname(store), aside), "utf8"), "{oops");
  assert.deepEqual([...x.loadShares()], ["joy/A"]);
  fs.rmSync(store);
  fs.mkdirSync(store); // reading it fails with EISDIR
  assert.throws(() => x.setShared("joy/B", true));
  assert.ok(fs.statSync(store).isDirectory());
  fs.rmSync(store, { recursive: true });
});

test("removing a user drops their shares, whatever the case", () => {
  reset(["joy/A", "Joy/B", "joyce/C", "mum/D"]);
  x.dropUserShares("joy");
  assert.deepEqual([...x.loadShares()].sort(), ["joyce/C", "mum/D"]);
});

test("a move into a house folder drops the share, a move inside keeps it", () => {
  reset(["joy/A", "joy/B"]);
  x.moveShares("joy/A", "Movies/A", users);
  x.moveShares("joy/B", "joy/Sub/B", users);
  assert.deepEqual([...x.loadShares()], ["joy/Sub/B"]);
});

test("reads check the real path too, so a symlink can't reach a private file", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "drive-link-"));
  fs.mkdirSync(path.join(root, "joy", "secret"), { recursive: true });
  fs.writeFileSync(path.join(root, "joy", "secret", "a.mp4"), "x");
  fs.mkdirSync(path.join(root, "Movies"));
  fs.symlinkSync(path.join(root, "joy", "secret"), path.join(root, "Movies", "peek"));
  const abs = fs.realpathSync(path.join(root, "Movies", "peek", "a.mp4"));
  assert.throws(() => x.assertSees(root, "Movies/peek/a.mp4", abs, mum, users, new Set()), (err) => err.status === 404);
  assert.doesNotThrow(() => x.assertSees(root, "Movies/peek/a.mp4", abs, joy, users, new Set()));
  // another user's private file by its exact path: 404 (the file and thumb routes)
  const own = fs.realpathSync(path.join(root, "joy", "secret", "a.mp4"));
  assert.throws(() => x.assertSees(root, "joy/secret/a.mp4", own, mum, users, new Set()), (err) => err.status === 404);
});
