// Run: node --test tests/
// lib/config.ts keeps data/ under the working directory, so each run uses a temp one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mains-"));
process.chdir(dir);
const c = await import("../lib/config.ts");
c.setPassword("owner-pass");

test("no mains plug by default", () => {
  assert.equal(c.getMains(), null);
  assert.equal(c.isSuperProtectedControl("plug", "switch_1"), false);
});

test("the mains plug's switch can never be turned off and joins the protected set", () => {
  c.setMains({ deviceId: "plug", code: "switch_1" });
  assert.deepEqual(c.getMains(), { deviceId: "plug", code: "switch_1" });
  assert.equal(c.isSuperProtectedControl("plug", "switch_1"), true);
  assert.equal(c.isSuperProtectedControl("plug", "child_lock"), false);
  assert.equal(c.isControlProtected("plug", "switch_1"), true);
});

test("the lifeline switch still works alongside the mains plug", () => {
  c.setSuperProtected({ deviceId: "panel", code: "switch_2" });
  assert.equal(c.isSuperProtectedControl("panel", "switch_2"), true);
  assert.equal(c.isSuperProtectedControl("plug", "switch_1"), true);
});

test("clearing the mains plug frees its switch from the always-on rule", () => {
  c.setMains(null);
  assert.equal(c.getMains(), null);
  assert.equal(c.isSuperProtectedControl("plug", "switch_1"), false);
  assert.equal(c.isSuperProtectedControl("panel", "switch_2"), true);
});

test("isMainsControl names only the mains plug's switch", () => {
  c.setMains({ deviceId: "plug", code: "switch_1" });
  assert.equal(c.isMainsControl("plug", "switch_1"), true);
  assert.equal(c.isMainsControl("panel", "switch_2"), false);
  c.setMains(null);
  assert.equal(c.isMainsControl("plug", "switch_1"), false);
});
