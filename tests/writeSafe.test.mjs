// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const cwd = process.cwd();
const root = fs.mkdtempSync(path.join(os.tmpdir(), "safe-"));
fs.mkdirSync(path.join(root, "data"));
const { writeSafe } = await import("../lib/writeSafe.ts");
const gateway = require("../device-gateway/src/writeSafe.js");

for (const [name, write] of [["app", writeSafe], ["gateway", gateway.writeSafe]]) {
  test(`${name}: a write that fails leaves the old file and no leftovers`, (t) => {
    const dir = fs.mkdtempSync(path.join(root, "w-"));
    const file = path.join(dir, "config.json");
    write(file, "old", 0o600);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const full = () => { throw Object.assign(new Error("no space left"), { code: "ENOSPC" }); };
    t.mock.method(require("node:fs"), "fsyncSync", full);
    assert.throws(() => write(file, "new"), /no space/);
    assert.equal(fs.readFileSync(file, "utf8"), "old");
    assert.deepEqual(fs.readdirSync(dir), ["config.json"]);
  });
}

test("unreadable settings never look like a hub that was not set up", async () => {
  process.chdir(root);
  const { isOnboarded, setPassword, setHouseName } = await import("../lib/config.ts");
  process.chdir(cwd);
  const file = path.join(root, "data", "config.json");
  assert.equal(isOnboarded(), false); // no file yet
  setPassword("a test password");
  setHouseName("Test");
  assert.equal(isOnboarded(), true);
  const good = fs.readFileSync(file, "utf8");
  for (const broken of ["", good.slice(0, 40)]) {
    fs.writeFileSync(file, broken);
    assert.throws(isOnboarded);
    assert.throws(() => setHouseName("Other"));
    assert.equal(fs.readFileSync(file, "utf8"), broken);
  }
});
