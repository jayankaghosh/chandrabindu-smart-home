// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { WattageLearner } = require("../device-gateway/src/wattage.js");

const T = Date.UTC(2026, 11, 19, 20, 0, 0); // the moment the control changes

// A fake gateway with the mains plug (cur_power scale 1) and a learner writing to a temp file.
function setup() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "wattage-")), "wattage.json");
  const mains = {
    connected: true,
    lastSeenAt: 0,
    status: { cur_power: 0 },
    meta: { id: "mains", functions: [{ code: "switch_1" }, { code: "cur_power", scale: 1 }] },
  };
  const gateway = { connections: new Map([["mains", mains]]), alwaysOn: [{ deviceId: "mains", code: "switch_1", kind: "mains" }] };
  const learner = new WattageLearner(gateway, { file });
  const saved = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {});
  return { learner, mains, saved, file };
}

// Mains reads `before(t)` W up to the change and `after(t)` W from then on, sampled every second
// from 10 s before to 10 s after; `onSample` can tweak each step. Returns the evaluated results.
function run({ learner, mains }, { before, after, changes, onSample = () => {} }) {
  const results = [];
  for (let t = T - 10_000; t <= T + 10_000; t += 1000) {
    mains.status.cur_power = Math.round((t < T ? before(t) : after(t)) * 10);
    mains.lastSeenAt = t;
    onSample(t);
    for (const c of changes) if (c.at === t) learner.onChange(c);
    learner.sample(t);
    results.push(...learner.evaluate(t));
  }
  return results;
}

const on = { deviceId: "panel", code: "switch_1", value: true, prev: false, at: T };

test("a clean on transition records after minus before as one reading", () => {
  const s = setup();
  const res = run(s, { before: () => 300, after: () => 360, changes: [on] });
  assert.deepEqual(res, [{ key: "panel::switch_1", watts: 60 }]);
  assert.deepEqual(s.saved().readings, { "panel::switch_1": [60] });
});

test("an off transition records before minus after", () => {
  const s = setup();
  const res = run(s, { before: () => 360, after: () => 300, changes: [{ ...on, value: false, prev: true }] });
  assert.deepEqual(res, [{ key: "panel::switch_1", watts: 60 }]);
});

test("a fan speed change from off is read per speed, and back to off for the speed it left", () => {
  const s = setup();
  run(s, { before: () => 300, after: () => 345, changes: [{ deviceId: "fan", code: "fan_1", value: "50", prev: "0", at: T }] });
  const s2 = { ...s, learner: new WattageLearner(s.learner.gateway, { file: s.file }) };
  const res = run(s2, { before: () => 345, after: () => 300, changes: [{ deviceId: "fan", code: "fan_1", value: "0", prev: "50", at: T }] });
  assert.deepEqual(res, [{ key: "fan::fan_1::50", watts: 45 }]);
  assert.deepEqual(s.saved().readings["fan::fan_1::50"], [45, 45]);
});

test("another control changing inside the window throws the reading away", () => {
  const s = setup();
  const other = { deviceId: "kitchen", code: "switch_2", value: true, prev: false, at: T + 4000 };
  const res = run(s, { before: () => 300, after: (t) => (t < T + 4000 ? 360 : 400), changes: [on, other] });
  assert.ok(res.every((r) => r.discard), JSON.stringify(res));
  assert.equal(s.saved().readings, undefined);
});

test("the mains plug not reporting in a window throws the reading away", () => {
  const s = setup();
  const res = run(s, {
    before: () => 300,
    after: () => 360,
    changes: [on],
    onSample: (t) => {
      if (t > T) s.mains.connected = false;
    },
  });
  assert.deepEqual(res, [{ key: "panel::switch_1", discard: "mains" }]);
});

test("a jumpy mains power before the change (a big appliance cycling) throws the reading away", () => {
  const s = setup();
  const res = run(s, { before: (t) => (Math.floor(t / 1000) % 2 ? 300 : 1200), after: () => 360, changes: [on] });
  assert.deepEqual(res, [{ key: "panel::switch_1", discard: "noisy" }]);
});

test("the mains plug's own switch and its readings are never learned", () => {
  const s = setup();
  const res = run(s, {
    before: () => 300,
    after: () => 360,
    changes: [{ deviceId: "mains", code: "switch_1", value: true, prev: false, at: T }, { deviceId: "mains", code: "cur_power", value: 3600, prev: 3000, at: T }],
  });
  assert.deepEqual(res, []);
});

test("only the last 30 readings are kept, and a manual wattage set by the app survives", () => {
  const s = setup();
  fs.writeFileSync(s.file, JSON.stringify({ readings: { "panel::switch_1": Array(30).fill(10) }, manual: { "panel::switch_1": 75 } }));
  run(s, { before: () => 300, after: () => 360, changes: [on] });
  const out = s.saved();
  assert.equal(out.readings["panel::switch_1"].length, 30);
  assert.equal(out.readings["panel::switch_1"].at(-1), 60);
  assert.deepEqual(out.manual, { "panel::switch_1": 75 });
});
