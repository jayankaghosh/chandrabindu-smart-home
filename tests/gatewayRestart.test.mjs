// Run: node --test tests/
// What the gateway does when a panel comes back: after a restart, a power cut or a dropped connection.
import test from "node:test";
import assert from "node:assert/strict";
import EventEmitter from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const files = {
  "automations.json": { automations: [{ id: "r", name: "All on", enabled: true, match: "all", conditions: [{ deviceId: "panel", code: "switch_1", value: true }], actions: [{ deviceId: "other", code: "switch_1", value: true }] }] },
  "config.json": { protectedControls: { panel: ["switch_2"], plug: ["switch_1"] }, autoRestoreProtected: true, mains: { deviceId: "plug", code: "switch_1" } },
};
const real = fs.readFileSync;
const cjsFs = require("node:fs");
cjsFs.readFileSync = (p, ...a) => {
  const name = Object.keys(files).find((f) => String(p).endsWith(`/data/${f}`));
  return name ? JSON.stringify(files[name]) : real(p, ...a);
};
cjsFs.watchFile = () => {};
cjsFs.appendFileSync = () => {};
cjsFs.mkdirSync = () => {};
console.log = () => {};
const { RuleEngine } = require("../device-gateway/src/rules.js");
const { ProtectedGuard } = require("../device-gateway/src/protect.js");

function house() {
  const g = new EventEmitter();
  g.sent = [];
  g.deliberateOff = new Set();
  g.conns = { panel: { connected: false, status: {} }, plug: { connected: false, status: {} }, other: { connected: true, status: { switch_1: false } } };
  g.get = (id) => g.conns[id] ?? null;
  g.command = async (id, cmds) => { g.sent.push([id, cmds[0].code, cmds[0].value]); };
  g.connect = (id, status) => { g.conns[id] = { connected: true, status }; g.emit("state", { deviceId: id, connected: true }); };
  g.drop = (id) => { g.conns[id].connected = false; g.emit("state", { deviceId: id, connected: false }); };
  g.change = (id, code, value) => { g.conns[id].status[code] = value; g.emit("change", { deviceId: id, code, value }); };
  return g;
}

test("a switch that was already on when the gateway starts doesn't set off its rule", () => {
  const g = house();
  new RuleEngine(g).start();
  g.connect("panel", { switch_1: true });
  g.change("other", "switch_1", true);
  assert.deepEqual(g.sent, []);
});

test("nor when its panel drops off and comes back", () => {
  const g = house();
  new RuleEngine(g).start();
  g.connect("panel", { switch_1: true });
  g.drop("panel");
  g.change("other", "switch_1", true);
  g.connect("panel", { switch_1: true });
  g.change("other", "switch_1", false);
  assert.deepEqual(g.sent, []);
});

test("a real press still does", () => {
  const g = house();
  new RuleEngine(g).start();
  g.connect("panel", { switch_1: false });
  g.change("panel", "switch_1", true);
  assert.deepEqual(g.sent, [["other", "switch_1", true]]);
});

test("a switch protected since the rules were loaded is left alone", () => {
  const g = house();
  new RuleEngine(g).start();
  g.connect("panel", { switch_1: false });
  files["config.json"].protectedControls.other = ["switch_1"];
  g.change("panel", "switch_1", true);
  delete files["config.json"].protectedControls.other;
  assert.deepEqual(g.sent, []);
});

test("a protected switch found off when its panel comes back is turned on, the mains plug is not", () => {
  const g = house();
  new ProtectedGuard(g).start();
  g.connect("panel", { switch_1: false, switch_2: false });
  g.connect("plug", { switch_1: false }); // the superadmin may have switched it off before the restart
  assert.deepEqual(g.sent, [["panel", "switch_2", true]]);
});

test("one that is on, or with auto-restore off, is left alone", () => {
  const g = house();
  new ProtectedGuard(g).start();
  g.connect("panel", { switch_2: true });
  files["config.json"].autoRestoreProtected = false;
  const h = house();
  new ProtectedGuard(h).start();
  h.connect("panel", { switch_2: false });
  files["config.json"].autoRestoreProtected = true;
  assert.deepEqual([...g.sent, ...h.sent], []);
});
