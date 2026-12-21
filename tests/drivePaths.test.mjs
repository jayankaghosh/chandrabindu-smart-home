// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const d = await import("../lib/drivePaths.ts");
const U = ["admin", "joy"];

test("kindOf", () => {
  assert.equal(d.kindOf("Movie.MKV", false), "video");
  assert.equal(d.kindOf("setup.exe", false), "other");
  assert.equal(d.kindOf("x", true), "folder");
  assert.equal(d.kindOf("a.HEIC", false), "image");
  assert.equal(d.kindOf("a.pdf", false), "pdf");
  assert.equal(d.kindOf("a.md", false), "text");
  assert.equal(d.kindOf("a.opus", false), "audio");
  assert.equal(d.kindOf("noext", false), "other");
});

test("mimeOf", () => {
  assert.equal(d.mimeOf("a.jpg"), "image/jpeg");
  assert.equal(d.mimeOf("a.PDF"), "application/pdf");
  assert.equal(d.mimeOf("a.zzz"), "application/octet-stream");
});

test("cleanRel", () => {
  assert.equal(d.cleanRel("/joy//a.txt"), "joy/a.txt");
  assert.equal(d.cleanRel("joy\\a.txt"), "joy/a.txt");
  assert.equal(d.cleanRel(""), "");
  for (const bad of ["joy/../admin", "..", "joy/./a", "a\0b", ".uploads", "joy/.uploads-x/a"])
    assert.throws(() => d.cleanRel(bad), (e) => e instanceof d.DrivePathError && e.status === 400, bad);
});

test("resolveInRoot", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "drive-"));
  fs.mkdirSync(path.join(root, "joy"));
  fs.writeFileSync(path.join(root, "joy", "a.txt"), "x");
  fs.symlinkSync("/etc", path.join(root, "joy", "out"));
  const rr = fs.realpathSync(root);
  assert.equal(d.resolveInRoot(root, "joy/a.txt", true), path.join(rr, "joy", "a.txt"));
  assert.equal(d.resolveInRoot(root, "", true), rr);
  assert.throws(() => d.resolveInRoot(root, "joy/out/passwd", true), (e) => e.status === 403);
  assert.throws(() => d.resolveInRoot(root, "joy/out/new", false), (e) => e.status === 403);
  assert.throws(() => d.resolveInRoot(root, "joy/missing", true), (e) => e.status === 404);
  assert.equal(d.resolveInRoot(root, "joy/new/deep.txt", false), path.join(rr, "joy", "new", "deep.txt"));
  assert.throws(() => d.resolveInRoot(root, "../x", false), (e) => e.status === 400);
});

test("ownerOf and canWrite", () => {
  assert.equal(d.ownerOf("joy/x.pdf", U), "joy");
  assert.equal(d.ownerOf("Movies/x.mkv", U), "house");
  assert.equal(d.ownerOf("", U), "house");
  const joy = { username: "joy", role: "user" };
  const admin = { username: "admin", role: "admin" };
  assert.equal(d.canWrite("joy/a", joy, U), true);
  assert.equal(d.canWrite("joy", joy, U), true);
  assert.equal(d.canWrite("mom/a", joy, U), false);
  assert.equal(d.canWrite("mom/a", admin, U), true);
  assert.equal(d.canWrite("Movies/a", joy, U), false);
  assert.equal(d.canWrite("Movies/a", admin, U), true);
  assert.equal(d.canWrite("", admin, U), false);
  assert.equal(d.canWrite("", joy, U), false);
  // Listing: admins may add house folders at the root, nobody may change the root itself.
  assert.equal(d.canAddTo("", admin, U), true);
  assert.equal(d.canAddTo("", joy, U), false);
  assert.equal(d.canAddTo("joy", joy, U), true);
  assert.equal(d.canAddTo("Movies", joy, U), false);
});

test("uniqueName", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drive-"));
  assert.equal(d.uniqueName(dir, "a.jpg"), "a.jpg");
  fs.writeFileSync(path.join(dir, "a.jpg"), "");
  assert.equal(d.uniqueName(dir, "a.jpg"), "a (2).jpg");
  fs.writeFileSync(path.join(dir, "a (2).jpg"), "");
  assert.equal(d.uniqueName(dir, "a.jpg"), "a (3).jpg");
  fs.writeFileSync(path.join(dir, "b"), "");
  assert.equal(d.uniqueName(dir, "b"), "b (2)");
});
