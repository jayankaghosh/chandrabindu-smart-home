import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const x = await import("../lib/driveIndex.ts");
const e = (p, size = 1, mtime = 1) => {
  const name = p.split("/").pop();
  return { path: p, name, parent: p.split("/").slice(0, -1).join("/"), owner: "house", kind: name.endsWith(".jpg") ? "image" : name.endsWith(".mkv") ? "video" : name.endsWith(".pdf") ? "pdf" : name.endsWith(".txt") ? "text" : "folder", size, mtime };
};
const all = [
  e("joy", 0), e("joy/Holiday Goa", 0), e("joy/Holiday Goa/beach.jpg", 50, 5),
  e("mom/Recipes/Dosa.pdf", 10, 4), e("Movies/Dune Part Two.mkv", 900, 3), e("joy/notes.txt", 5, 2),
  e("joy/Café.jpg", 7, 1),
];
const S = { scope: "shared", user: "joy" };

test("search", () => {
  assert.equal(x.searchEntries(all, "dune", S)[0].name, "Dune Part Two.mkv");
  assert.deepEqual(x.searchEntries(all, "goa beach", S).map((r) => r.name), ["beach.jpg"]);
  assert.deepEqual(x.searchEntries(all, "dosa", { scope: "mine", user: "joy" }), []);
  assert.equal(x.fold("Café"), "cafe");
  assert.deepEqual(x.searchEntries(all, "cafe", S).map((r) => r.name), ["Café.jpg"]);
  assert.deepEqual(x.searchEntries(all, "e", { ...S, kind: "video" }).map((r) => r.name), ["Dune Part Two.mkv"]);
  assert.equal(x.searchEntries(all, "goa", S)[0].name, "Holiday Goa");
  assert.equal(x.searchEntries(all, "e", { ...S, limit: 2 }).length, 2);
  assert.equal(x.scopeRoot("mine", "joy"), "joy");
  assert.equal(x.scopeRoot("shared", "joy"), "");
});

test("empty query lists a kind, newest first", () => {
  assert.deepEqual(x.searchEntries(all, "", { ...S, kind: "image" }).map((r) => r.name), ["beach.jpg", "Café.jpg"]);
  assert.deepEqual(x.searchEntries(all, "  ", { scope: "mine", user: "joy", kind: "image" }).map((r) => r.name), ["beach.jpg", "Café.jpg"]);
  assert.deepEqual(x.searchEntries(all, "", S), []);
});

test("list", () => {
  const byName = x.listEntries(all, "joy", { sort: "name", order: "asc" });
  assert.equal(byName[0].name, "Holiday Goa");
  assert.equal(byName[1].name, "Café.jpg");
  const bySize = x.listEntries(all, "joy", { sort: "size", order: "desc" });
  assert.deepEqual(bySize.map((r) => r.name), ["Holiday Goa", "Café.jpg", "notes.txt"]);
  assert.deepEqual(x.listEntries(all, "joy", { sort: "name", order: "asc", kind: "text" }).map((r) => r.name), ["notes.txt"]);
});

test("walk skips dotfiles and .uploads, not symlinks", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "idx-"));
  fs.mkdirSync(path.join(root, "joy", ".uploads"), { recursive: true });
  fs.writeFileSync(path.join(root, "joy", ".uploads", "x.part"), "x");
  fs.writeFileSync(path.join(root, "joy", ".DS_Store"), "x");
  fs.writeFileSync(path.join(root, "joy", "a.txt"), "abc");
  fs.symlinkSync("/etc", path.join(root, "link"));
  const w = x.walk(root, ["joy"]);
  assert.deepEqual(w.map((r) => r.path).sort(), ["joy", "joy/a.txt"]);
  assert.equal(w.find((r) => r.path === "joy/a.txt").size, 3);
  assert.equal(w.find((r) => r.path === "joy").owner, "joy");
});

test("singleton", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "idx-"));
  fs.writeFileSync(path.join(root, "a.txt"), "a");
  assert.equal(x.getIndex(root, []).length, 1);
  fs.writeFileSync(path.join(root, "b.txt"), "b");
  assert.equal(x.getIndex(root, []).length, 1); // cached
  x.invalidate();
  assert.equal(x.getIndex(root, []).length, 2);
  x.upsert({ ...e("c/d.txt"), path: "c/d.txt" });
  x.upsert({ ...e("c"), kind: "folder" });
  assert.equal(x.getIndex(root, []).length, 4);
  x.removePrefix("c");
  assert.deepEqual(x.getIndex(root, []).map((r) => r.path).sort(), ["a.txt", "b.txt"]);
});
