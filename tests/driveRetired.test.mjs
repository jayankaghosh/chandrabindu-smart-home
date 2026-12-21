import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drive-retired-"));
process.chdir(tmp);
fs.mkdirSync(path.join(tmp, "data"));
fs.writeFileSync(path.join(tmp, "data", "config.json"), JSON.stringify({ passwordHash: "x", passwordSalt: "y", sessionSecret: "z", users: [] }));
const c = await import("../lib/config.ts");
const { canSee } = await import("../lib/driveShares.ts");

test("a removed user's folder stays private; adding the name back gives it back", () => {
  c.addUser("joy", "secret1");
  c.addUser("mum", "secret1");
  c.removeUser("JOY", "admin");
  assert.deepEqual(c.getDriveRetired(), ["joy"]);
  const users = ["admin", "mum", ...c.getDriveRetired()];
  const mum = { username: "mum", role: "user" };
  assert.equal(canSee("joy/x.mp4", mum, users, new Set()), false);
  assert.equal(canSee("joy/x.mp4", { username: "admin", role: "admin" }, users, new Set()), true);
  c.removeUser("joy", "admin"); // already gone: no duplicate
  assert.deepEqual(c.getDriveRetired(), ["joy"]);
  c.addUser("Joy", "secret1");
  assert.deepEqual(c.getDriveRetired(), []);
});

test("house is a reserved username", () => {
  assert.throws(() => c.addUser("House", "secret1"), /reserved/);
});
