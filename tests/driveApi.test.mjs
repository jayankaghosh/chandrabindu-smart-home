import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const d = await import("../lib/drive.ts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drive-api-"));

test("driveStatus: unset, missing, empty, populated", () => {
  delete process.env.DRIVE_ROOT;
  assert.deepEqual(d.driveStatus(), { enabled: false, connected: false });
  process.env.DRIVE_ROOT = path.join(tmp, "nope");
  assert.deepEqual(d.driveStatus(), { enabled: true, connected: false });
  const empty = path.join(tmp, "empty");
  fs.mkdirSync(empty);
  process.env.DRIVE_ROOT = empty;
  assert.equal(d.driveStatus().connected, false);
  const full = path.join(tmp, "full");
  fs.mkdirSync(path.join(full, "joy"), { recursive: true });
  process.env.DRIVE_ROOT = full;
  assert.deepEqual(d.driveStatus(), { enabled: true, connected: true });
});

test("a dot-only root counts as empty (.uploads alone is not a mounted disk)", () => {
  const r = path.join(tmp, "dots");
  fs.mkdirSync(path.join(r, ".uploads"), { recursive: true });
  process.env.DRIVE_ROOT = r;
  assert.equal(d.driveStatus().connected, false);
});

test("single-segment names", () => {
  for (const bad of ["", ".", "..", "a/b", "a\\b", "a\0b", ".hidden"]) assert.throws(() => d.cleanName(bad), (e) => e.status === 400);
  assert.equal(d.cleanName(" Trip "), "Trip");
});

test("content disposition has RFC 5987 and an ASCII fallback", () => {
  const h = d.contentDisposition("attachment", 'Café "x".jpg');
  assert.ok(h.startsWith("attachment; "));
  assert.ok(h.includes("filename*=UTF-8''Caf%C3%A9%20%22x%22.jpg"));
  assert.match(h, /filename="[\x20-\x7e]*"/);
  assert.ok(!/filename="[^"]*"[^;]*"/.test(h.replace(/filename\*=.*$/, "")));
});

test("structural entries can never be renamed, moved or deleted", () => {
  const users = ["joy"];
  assert.ok(d.isStructural("", users));
  assert.ok(d.isStructural("joy", users));
  assert.ok(!d.isStructural("Movies", users)); // house top-level: admins only, via canWrite
  assert.ok(!d.isStructural("joy/a", users));
});
