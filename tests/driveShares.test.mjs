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
  return { path: p, name, parent, owner: p.startsWith("Theatre") ? "house" : p.split("/")[1] ?? "", kind, size: 1, mtime: 1 };
};
const all = [
  "Drive", "Drive/joy", "Drive/joy/A", "Drive/joy/A/b", "Drive/joy/A/b/c.mp4", "Drive/joy/Photos", "Drive/joy/Photos/Trip", "Drive/joy/Photos/Trip/beach.jpg",
  "Drive/joy/Photos/private.jpg", "Drive/joy/secret.mp4", "Drive/mum", "Theatre", "Theatre/Dune.mp4",
].map(e);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drive-shares-"));
process.chdir(tmp);
const store = path.join(tmp, "data", "driveShares.json");
const reset = (shared) => {
  fs.mkdirSync(path.dirname(store), { recursive: true });
  fs.writeFileSync(store, JSON.stringify({ shared }));
};

test("private by default, for the admin too; Theatre is everyone's, and nothing else at the top shows", () => {
  const none = new Set();
  assert.equal(x.canSee("Drive/joy/secret.mp4", mum, users, none), false);
  assert.equal(x.canSee("Drive/joy", mum, users, none), false);
  assert.equal(x.canSee("Drive/joy/secret.mp4", joy, users, none), true);
  assert.equal(x.canSee("Drive/joy/secret.mp4", admin, users, none), false);
  assert.equal(x.canSee("Drive/joy/secret.mp4", admin, users, new Set(["Drive/joy/secret.mp4"])), true);
  assert.equal(x.canSee("Drive", mum, users, none), true);
  for (const p of ["joy/secret.mp4", "Old films", "Drive/stranger/x", "Drive/stray.txt", "Theatre2/x"]) assert.equal(x.canSee(p, admin, users, none), false, p);
  assert.equal(x.canSee("Theatre/Dune.mp4", mum, users, none), true);
  assert.equal(x.canSee("", mum, users, none), true);
});

test("a shared folder shares everything inside it", () => {
  const s = new Set(["Drive/joy/A"]);
  assert.equal(x.canSee("Drive/joy/A/b/c.mp4", mum, users, s), true);
  assert.equal(x.sharedVia("Drive/joy/A/b/c.mp4", s), "Drive/joy/A");
  assert.equal(x.sharedVia("Drive/joy/A", s), "Drive/joy/A");
  assert.equal(x.sharedVia("Drive/joy/Ab", s), null);
  assert.deepEqual(x.shareInfo("Drive/joy/A/b", users, s), { shared: true, sharedVia: "Drive/joy/A" });
  assert.deepEqual(x.shareInfo("Drive/joy/A", users, s), { shared: true });
  assert.deepEqual(x.shareInfo("Drive/joy/secret.mp4", users, s), { shared: false });
  assert.deepEqual(x.shareInfo("Theatre", users, s), { shared: false });
});

test("a hidden folder above shared items lists only the shared roots, flattened", () => {
  const s = new Set(["Drive/joy/Photos/Trip"]);
  const roots = (p) => x.visibleRootsUnder(p, all, mum, users, s).map((r) => r.path);
  assert.deepEqual(roots("Drive/joy"), ["Drive/joy/Photos/Trip"]);
  assert.deepEqual(roots("Drive/joy/Photos"), ["Drive/joy/Photos/Trip"]);
  assert.deepEqual(x.visibleRootsUnder("Drive/joy", all, mum, users, new Set()), []);
  assert.deepEqual(roots("Drive"), ["Drive/joy/Photos/Trip"], "Shared by others");
  assert.deepEqual(x.visibleRootsUnder("Drive", all, joy, users, s), [], "never one's own");
});

test("search and kind listings never return a private item to someone else", () => {
  const s = new Set(["Drive/joy/Photos/Trip"]);
  const visible = (en) => x.canSee(en.path, mum, users, s);
  const q = (text, kind) => idx.searchEntries(all, text, { scope: "shared", home: "Drive/mum", kind, visible }).map((r) => r.path);
  assert.deepEqual(q("secret"), []);
  assert.deepEqual(q("private"), []);
  assert.deepEqual(q("", "video").sort(), ["Theatre/Dune.mp4"]);
  assert.deepEqual(q("", "image"), ["Drive/joy/Photos/Trip/beach.jpg"]);
  assert.deepEqual(idx.listEntries(all, "Drive/joy/Photos", { sort: "name", order: "asc", visible }).map((r) => r.path), ["Drive/joy/Photos/Trip"]);
});

test("search results carry shared and sharedVia", () => {
  const s = new Set(["Drive/joy/Photos/Trip"]);
  const visible = (en) => x.canSee(en.path, mum, users, s);
  const r = x.annotateShares(idx.searchEntries(all, "", { scope: "shared", home: "Drive/mum", kind: "image", visible }), users, s);
  assert.deepEqual(r.map((e) => [e.path, e.shared, e.sharedVia]), [["Drive/joy/Photos/Trip/beach.jpg", true, "Drive/joy/Photos/Trip"]]);
});

test("rename rewrites stored paths, delete drops them", () => {
  reset(["Drive/joy/Photos/Trip", "Drive/joy/Photos/Trip/x.jpg", "Drive/joy/PhotosOld"]);
  x.renameShares("Drive/joy/Photos", "Drive/joy/Pics");
  assert.deepEqual([...x.loadShares()].sort(), ["Drive/joy/Pics/Trip", "Drive/joy/Pics/Trip/x.jpg", "Drive/joy/PhotosOld"].sort());
  x.dropShares("Drive/joy/Pics");
  assert.deepEqual([...x.loadShares()], ["Drive/joy/PhotosOld"]);
});

test("share writes merge with what is on disk", () => {
  reset(["Drive/joy/A"]);
  x.setShared("Drive/joy/B", true);
  x.setShared("Drive/mum/C", true);
  x.setShared("Drive/joy/A", false);
  assert.deepEqual([...x.loadShares()].sort(), ["Drive/joy/B", "Drive/mum/C"]);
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
  const s = new Set(["Drive/joy/A"]);
  const r = (rel, on, who) => x.shareRefusal(rel, on, who, users, s);
  assert.deepEqual(r("Drive/joy/A/b", false, joy), { status: 409, error: "Shared by folder A" });
  assert.deepEqual(r("Drive/joy/A/b", false, admin), { status: 409, error: "Shared by folder A" });
  assert.equal(r("Drive/joy", true, joy).status, 400);
  assert.equal(r("Drive/joy", true, admin).status, 400);
  assert.deepEqual(r("Theatre", true, admin), { status: 400, error: "Everyone already sees Theatre" });
  assert.equal(r("", true, admin).status, 400);
  assert.equal(r("Drive/joy/secret.mp4", true, mum).status, 404);
  assert.equal(r("Drive/joy/A/b", true, mum).status, 404);
  assert.equal(r("Drive/joy/secret.mp4", true, joy), null);
  assert.equal(r("Drive/joy/A", false, joy), null);
  assert.equal(r("Drive/joy/secret.mp4", true, admin), null);
});

test("owners match case-insensitively; share lookups stay exact", async () => {
  const { ownerOf, canWrite } = await import("../lib/drivePaths.ts");
  assert.equal(ownerOf("Drive/Joy/secret.mp4", users), "joy");
  assert.equal(ownerOf("Drive/JOY", users), "joy");
  assert.equal(canWrite("Drive/Joy/x", mum, users), false);
  assert.equal(x.canSee("Drive/Joy/secret.mp4", mum, users, new Set()), false);
  assert.equal(x.canSee("Drive/Joy/secret.mp4", mum, users, new Set(["Drive/joy/secret.mp4"])), false);
  // listing Joy/x for mum: hidden and nothing shared under it -> the route answers 404
  assert.deepEqual(x.visibleRootsUnder("Drive/Joy/x", all, mum, users, new Set()), []);
});

test("a full walk drops shares for paths that are gone; a failed walk keeps them", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "drive-prune-"));
  fs.mkdirSync(path.join(root, "Drive", "joy", "here"), { recursive: true });
  reset(["Drive/joy/here", "Drive/joy/gone"]);
  idx.invalidate();
  idx.getIndex(path.join(root, "missing"), users);
  assert.deepEqual([...x.loadShares()].sort(), ["Drive/joy/gone", "Drive/joy/here"]);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "drive-empty-"));
  idx.invalidate();
  idx.getIndex(empty, users); // an unplugged disk reads as an empty mount point
  assert.deepEqual([...x.loadShares()].sort(), ["Drive/joy/gone", "Drive/joy/here"]);
  idx.invalidate();
  idx.getIndex(root, users);
  assert.deepEqual([...x.loadShares()], ["Drive/joy/here"]);
  idx.invalidate();
});

test("a corrupt store is set aside, not overwritten; other read errors fail", () => {
  fs.rmSync(path.dirname(store), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(store), { recursive: true });
  fs.writeFileSync(store, "{oops");
  x.setShared("Drive/joy/A", true);
  const names = fs.readdirSync(path.dirname(store));
  const aside = names.find((n) => n.startsWith("driveShares.json.corrupt-"));
  assert.ok(aside);
  assert.equal(fs.readFileSync(path.join(path.dirname(store), aside), "utf8"), "{oops");
  assert.deepEqual([...x.loadShares()], ["Drive/joy/A"]);
  fs.rmSync(store);
  fs.mkdirSync(store); // reading it fails with EISDIR
  assert.throws(() => x.setShared("Drive/joy/B", true));
  assert.ok(fs.statSync(store).isDirectory());
  fs.rmSync(store, { recursive: true });
});

test("removing a user drops their shares, whatever the case", () => {
  reset(["Drive/joy/A", "Drive/Joy/B", "Drive/joyce/C", "Drive/mum/D"]);
  x.dropUserShares("joy");
  assert.deepEqual([...x.loadShares()].sort(), ["Drive/joyce/C", "Drive/mum/D"]);
});

test("a move into a house folder drops the share, a move inside keeps it", () => {
  reset(["Drive/joy/A", "Drive/joy/B"]);
  x.moveShares("Drive/joy/A", "Theatre/A", users);
  x.moveShares("Drive/joy/B", "Drive/joy/Sub/B", users);
  assert.deepEqual([...x.loadShares()], ["Drive/joy/Sub/B"]);
});

test("reads check the real path too, so a symlink can't reach a private file", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "drive-link-"));
  fs.mkdirSync(path.join(root, "Drive", "joy", "secret"), { recursive: true });
  fs.writeFileSync(path.join(root, "Drive", "joy", "secret", "a.mp4"), "x");
  fs.mkdirSync(path.join(root, "Theatre"));
  fs.symlinkSync(path.join(root, "Drive", "joy", "secret"), path.join(root, "Theatre", "peek"));
  const abs = fs.realpathSync(path.join(root, "Theatre", "peek", "a.mp4"));
  assert.throws(() => x.assertSees(root, "Theatre/peek/a.mp4", abs, mum, users, new Set()), (err) => err.status === 404);
  assert.doesNotThrow(() => x.assertSees(root, "Theatre/peek/a.mp4", abs, joy, users, new Set()));
  // another user's private file by its exact path: 404 (the file and thumb routes)
  const own = fs.realpathSync(path.join(root, "Drive", "joy", "secret", "a.mp4"));
  assert.throws(() => x.assertSees(root, "Drive/joy/secret/a.mp4", own, mum, users, new Set()), (err) => err.status === 404);
});
