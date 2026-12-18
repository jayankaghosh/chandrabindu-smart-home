// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const { HubUptime } = createRequire(import.meta.url)("../device-gateway/src/hubUptime.js");
const T = (h, m = 0, s = 0) => Date.UTC(2026, 11, 18, h, m, s);

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hub-"));
  const events = () => {
    const f = path.join(dir, "downtime.jsonl");
    return fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  };
  return { dir, events };
}

test("a machine that shut down and booted again is recorded with when it went and came back", () => {
  const { dir, events } = setup();
  const before = new HubUptime({ dir, bootAt: () => T(1) });
  before.start(T(9));
  before.beat(T(10, 0, 15)); // last sign of life before the power went
  before.stop();
  const after = new HubUptime({ dir, bootAt: () => T(10, 40) }); // the machine booted at 10:40
  after.start(T(10, 41));
  assert.deepEqual(events(), [{ down: T(10, 0, 15), up: T(10, 40), back: T(10, 41) }]);
});

test("restarting the services without a reboot isn't recorded", () => {
  const { dir, events } = setup();
  const a = new HubUptime({ dir, bootAt: () => T(1) });
  a.start(T(9));
  a.beat(T(10));
  a.stop();
  new HubUptime({ dir, bootAt: () => T(1, 0, 1) }).start(T(10, 2)); // same boot (the boot time wobbles by a second)
  assert.deepEqual(events(), []);
});

test("the very first start has nothing to compare with", () => {
  const { dir, events } = setup();
  new HubUptime({ dir, bootAt: () => T(1) }).start(T(9));
  assert.deepEqual(events(), []);
  assert.ok(fs.existsSync(path.join(dir, "alive.json")));
});
