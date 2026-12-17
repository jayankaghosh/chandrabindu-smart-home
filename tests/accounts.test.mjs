// Run: node --test tests/
// lib/config.ts keeps data/ under the working directory, so each run uses a temp one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "accounts-"));
process.chdir(dir);
const c = await import("../lib/config.ts");
c.setPassword("owner-pass");
c.addUser("maya", "maya-pass");
c.addUser("ravi", "ravi-pass", "admin");
const configFile = () => JSON.parse(fs.readFileSync(path.join(dir, "data/config.json"), "utf8"));

test("users carry a role; standard is the default", () => {
  assert.deepEqual(c.listUsers().map((u) => [u.username, u.role]), [["maya", "user"], ["ravi", "admin"]]);
  assert.equal(c.authenticate("ravi", "ravi-pass")?.role, "admin");
  assert.equal(c.authenticate("maya", "maya-pass")?.role, "user");
  assert.equal(c.authenticate("admin", "owner-pass")?.role, "admin");
});

test("the role is read live, so a change needs no sign-out", () => {
  const before = c.currentIdentity("maya");
  c.setUserRole("maya", "admin", "ravi");
  const after = c.currentIdentity("maya");
  assert.equal(after.role, "admin");
  assert.equal(after.stamp, before.stamp, "same session stays valid");
  c.setUserRole("maya", "user", "ravi");
});

test("stamps are unchanged for accounts without two-factor or an epoch", () => {
  const hash = configFile().users.find((u) => u.username === "maya").passwordHash;
  assert.equal(c.currentIdentity("maya").stamp, crypto.createHash("sha256").update(hash).digest("hex").slice(0, 16));
  assert.equal(c.currentIdentity("admin").role, "admin");
  assert.equal(c.currentIdentity("nobody"), null);
});

test("nobody deletes themselves or the super admin, or changes their own role", () => {
  assert.throws(() => c.removeUser("ravi", "ravi"), /yourself/);
  assert.throws(() => c.removeUser("admin", "ravi"), /super admin/i);
  assert.throws(() => c.setUserRole("ravi", "user", "ravi"), /your own/);
  c.addUser("temp", "temp-pass", "admin");
  c.removeUser("temp", "ravi");
  assert.equal(c.currentIdentity("temp"), null);
});

test("setting up or resetting an authenticator ends that person's sessions", () => {
  const s0 = c.currentIdentity("maya").stamp;
  c.setTotp("maya", "SECRETAAAA", ["h1", "h2"]);
  const s1 = c.currentIdentity("maya").stamp;
  assert.notEqual(s1, s0);
  assert.equal(c.getTotp("maya").secret, "SECRETAAAA");
  c.clearTotp("maya");
  assert.equal(c.getTotp("maya"), null);
  assert.equal(c.currentIdentity("maya").stamp, s0);
});

test("used steps and backup codes are remembered", () => {
  c.setTotp("admin", "SECRETBBBB", ["h1", "h2"]);
  c.useTotpStep("admin", 100);
  assert.equal(c.getTotp("admin").lastStep, 100);
  assert.equal(c.useBackupCode("admin", "h1"), true);
  assert.equal(c.useBackupCode("admin", "h1"), false, "only once");
  assert.equal(c.getTotp("admin").backupLeft, 1);
});

test("the epoch signs everyone out; the setting and secrets survive a password change", () => {
  const m = c.currentIdentity("maya").stamp;
  const a = c.currentIdentity("admin").stamp;
  c.bumpSessionEpoch();
  assert.notEqual(c.currentIdentity("maya").stamp, m);
  assert.notEqual(c.currentIdentity("admin").stamp, a);
  c.setTwoFactorRequired(true);
  c.setPassword("new-owner-pass");
  assert.equal(c.getTwoFactorRequired(), true);
  assert.equal(c.getTotp("admin").secret, "SECRETBBBB");
  assert.ok(configFile().sessionEpoch >= 1);
});
