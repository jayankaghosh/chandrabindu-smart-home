import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// getIndex prunes data/driveShares.json under the cwd: keep it away from a real checkout's data.
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "idx-cwd-")));
const x = await import("../lib/driveIndex.ts");
const e = (p, size = 1, mtime = 1) => {
  const name = p.split("/").pop();
  return { path: p, name, parent: p.split("/").slice(0, -1).join("/"), owner: "house", kind: name.endsWith(".jpg") ? "image" : name.endsWith(".mkv") ? "video" : name.endsWith(".pdf") ? "pdf" : name.endsWith(".txt") ? "text" : "folder", size, mtime };
};
const all = [
  e("Drive/joy", 0), e("Drive/joy/Holiday Goa", 0), e("Drive/joy/Holiday Goa/beach.jpg", 50, 5),
  e("Drive/mom/Recipes/Dosa.pdf", 10, 4), e("Theatre/Dune Part Two.mkv", 900, 3), e("Drive/joy/notes.txt", 5, 2),
  e("Drive/joy/Café.jpg", 7, 1),
];
const S = { scope: "shared", home: "Drive/joy" };

test("search", () => {
  assert.equal(x.searchEntries(all, "dune", S)[0].name, "Dune Part Two.mkv");
  assert.deepEqual(x.searchEntries(all, "goa beach", S).map((r) => r.name), ["beach.jpg"]);
  assert.deepEqual(x.searchEntries(all, "dosa", { scope: "mine", home: "Drive/joy" }), []);
  assert.equal(x.fold("Café"), "cafe");
  assert.deepEqual(x.searchEntries(all, "cafe", S).map((r) => r.name), ["Café.jpg"]);
  assert.deepEqual(x.searchEntries(all, "e", { ...S, kind: "video" }).map((r) => r.name), ["Dune Part Two.mkv"]);
  assert.equal(x.searchEntries(all, "goa", S)[0].name, "Holiday Goa");
  assert.equal(x.searchEntries(all, "e", { ...S, limit: 2 }).length, 2);
  assert.deepEqual(["mine", "others", "theatre", "shared"].map((s) => x.scopeRoot(x.parseScope(s), "Drive/joy")), ["Drive/joy", "Drive", "Theatre", ""]);
  assert.equal(x.parseScope("nope"), "shared");
  const names = (scope) => x.searchEntries(all, "a", { scope, home: "Drive/joy" }).map((r) => r.name).sort();
  assert.deepEqual(names("others"), ["Dosa.pdf"]);
  assert.deepEqual(names("theatre"), ["Dune Part Two.mkv"]);
});

test("someone's own files: not what describes the films, nor subtitles", () => {
  const own = (p) => x.isOwn(e(p));
  assert.deepEqual(["Drive/joy/beach.jpg", "Theatre/A/A.mkv", "Theatre/Library/a/poster.jpg", "Theatre/A/A.en.SRT", "Drive/joy/srt"].map(own), [true, true, false, false, true]);
});

test("empty query lists a kind, newest first", () => {
  assert.deepEqual(x.searchEntries(all, "", { ...S, kind: "image" }).map((r) => r.name), ["beach.jpg", "Café.jpg"]);
  assert.deepEqual(x.searchEntries(all, "  ", { scope: "mine", home: "Drive/joy", kind: "image" }).map((r) => r.name), ["beach.jpg", "Café.jpg"]);
  assert.deepEqual(x.searchEntries(all, "", S), []);
});

test("list", () => {
  const byName = x.listEntries(all, "Drive/joy", { sort: "name", order: "asc" });
  assert.equal(byName[0].name, "Holiday Goa");
  assert.equal(byName[1].name, "Café.jpg");
  const bySize = x.listEntries(all, "Drive/joy", { sort: "size", order: "desc" });
  assert.deepEqual(bySize.map((r) => r.name), ["Holiday Goa", "Café.jpg", "notes.txt"]);
  assert.deepEqual(x.listEntries(all, "Drive/joy", { sort: "name", order: "asc", kind: "text" }).map((r) => r.name), ["notes.txt"]);
});

test("walk skips dotfiles and .uploads, not symlinks", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "idx-"));
  fs.mkdirSync(path.join(root, "Drive", "joy", ".uploads"), { recursive: true });
  fs.writeFileSync(path.join(root, "Drive", "joy", ".uploads", "x.part"), "x");
  fs.writeFileSync(path.join(root, "Drive", "joy", ".DS_Store"), "x");
  fs.writeFileSync(path.join(root, "Drive", "joy", "a.txt"), "abc");
  fs.symlinkSync("/etc", path.join(root, "link"));
  const w = x.walk(root, ["joy"]);
  assert.deepEqual(w.map((r) => r.path).sort(), ["Drive", "Drive/joy", "Drive/joy/a.txt"]);
  assert.equal(w.find((r) => r.path === "Drive/joy/a.txt").size, 3);
  assert.equal(w.find((r) => r.path === "Drive/joy").owner, "joy");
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

test("a file copied straight onto the disk shows the next time Drive is opened", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "idx-"));
  fs.writeFileSync(path.join(root, "a.txt"), "1");
  x.invalidate();
  assert.equal(x.getIndex(root, []).length, 1);
  fs.writeFileSync(path.join(root, "b.txt"), "1");
  t.mock.timers.tick(1000);
  assert.equal(x.getIndex(root, []).length, 1); // one opening asks several times: one walk serves them
  t.mock.timers.tick(3000);
  assert.equal(x.getIndex(root, []).length, 2);
});

test("upsertPath adds a new file and the folders made for it, without a re-walk", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "idx-"));
  fs.writeFileSync(path.join(root, "a.txt"), "a");
  x.invalidate();
  assert.equal(x.getIndex(root, ["joy"]).length, 1);
  fs.mkdirSync(path.join(root, "Drive", "joy", "New"), { recursive: true });
  fs.writeFileSync(path.join(root, "Drive", "joy", "New", "b.jpg"), "bb");
  fs.writeFileSync(path.join(root, "other.txt"), "not upserted");
  x.upsertPath(root, "Drive/joy/New/b.jpg", ["joy"]);
  const idx = x.getIndex(root, ["joy"]);
  assert.deepEqual(idx.map((r) => r.path).sort(), ["Drive", "Drive/joy", "Drive/joy/New", "Drive/joy/New/b.jpg", "a.txt"]);
  const b = idx.find((r) => r.path === "Drive/joy/New/b.jpg");
  assert.equal(b.size, 2); assert.equal(b.kind, "image"); assert.equal(b.parent, "Drive/joy/New"); assert.equal(b.owner, "joy");
  assert.equal(idx.find((r) => r.path === "Drive/joy/New").kind, "folder");
  x.upsertPath(root, "Drive/joy/New/b.jpg", ["joy"]);
  assert.equal(x.getIndex(root, ["joy"]).length, 5); // no duplicates
});
