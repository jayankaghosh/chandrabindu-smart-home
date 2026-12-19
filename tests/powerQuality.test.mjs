// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import EventEmitter from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PowerQuality } = require("../device-gateway/src/powerQuality.js");

const T0 = Date.UTC(2026, 11, 18, 10, 0, 0);
const s = (n) => T0 + n * 1000;

function setup(pq = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "quality-"));
  const configPath = path.join(dir, "config.json");
  fs.writeFileSync(configPath, JSON.stringify({ mains: { deviceId: "plug", code: "switch_1" }, ...(pq.config || {}) }));
  const conn = { connected: true, status: {}, meta: { id: "plug", functions: [{ code: "switch_1" }, { code: "cur_voltage", scale: 1 }] } };
  const gateway = new EventEmitter();
  gateway.connections = new Map([["plug", conn]]);
  const emitted = [];
  gateway.on("quality", (q) => emitted.push(q));
  const q = new PowerQuality(gateway, { dir, configPath });
  q.reload();
  // Feed volts (scale 1, so raw = volts * 10) one per second from `at` seconds.
  const feed = (volts, at = 0) => volts.forEach((v, i) => { conn.status.cur_voltage = Math.round(v * 10); q.sample(s(at + i)); });
  const events = () => {
    const f = fs.readdirSync(dir).filter((n) => n.startsWith("quality-"));
    return f.flatMap((n) => fs.readFileSync(path.join(dir, n), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
  };
  return { q, conn, gateway, feed, events, emitted, configPath };
}

const steady = (v, n) => Array(n).fill(v);

test("low voltage for minSec is recorded, starting at the first low reading", () => {
  const { feed, events, emitted } = setup();
  // A gradual fall, so it is not also a sag.
  feed([230, 222, 212, 199, 192, 186, ...steady(192, 9), 230]);
  assert.deepEqual(events(), [{ type: "low", start: s(3), end: s(15), extremeV: 186 }]);
  const active = emitted.find((e) => e.active);
  assert.equal(active.type, "low");
  assert.equal(active.start, s(3));
  assert.deepEqual(emitted.at(-1), { active: false });
});

test("a dip shorter than minSec is not recorded or announced", () => {
  const { feed, events, emitted } = setup();
  feed([230, 222, 212, ...steady(198, 8), 230]);
  assert.deepEqual(events(), []);
  assert.equal(emitted.filter((e) => e.active).length, 0);
});

test("high voltage for minSec is recorded with its highest reading", () => {
  const { feed, events } = setup();
  feed([230, 255, 262, ...steady(258, 10), 240]);
  assert.deepEqual(events(), [{ type: "high", start: s(1), end: s(13), extremeV: 262 }]);
});

test("a sudden drop is a sag that ends when the voltage recovers", () => {
  const { feed, events, emitted } = setup();
  feed([232, 232, 210, 208, 215, 224, 230]);
  // Within sagV/2 (10 V) of 232 is 222 or more: the reading of 224.
  assert.deepEqual(events(), [{ type: "sag", start: s(2), end: s(5), extremeV: 208 }]);
  assert.equal(emitted.find((e) => e.active).type, "sag");
});

test("a sag that never recovers ends after 60 s", () => {
  const { feed, events } = setup();
  feed([232, ...steady(211, 70)]);
  const [ev] = events();
  assert.equal(ev.type, "sag");
  assert.equal(ev.start, s(1));
  assert.equal(ev.end, s(61));
});

test("readings while the plug is disconnected are ignored", () => {
  const { feed, events, conn } = setup();
  feed([230, 230]);
  conn.connected = false;
  feed(steady(150, 20), 2);
  conn.connected = true;
  feed([230, 230], 22);
  assert.deepEqual(events(), []);
});

test("a power cut is not a voltage event: coming back after a cut is not a sag or surge", () => {
  const { feed, events, conn } = setup();
  feed([240, 240]);
  conn.connected = false;
  feed([240], 2);
  conn.connected = true;
  feed([215, 215, 215], 3); // lower than before the cut, but it is a fresh start
  assert.deepEqual(events(), []);
});

test("threshold changes in config.json apply on reload", () => {
  const { q, feed, events, configPath } = setup();
  const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
  fs.writeFileSync(configPath, JSON.stringify({ ...cfg, powerQuality: { lowV: 210, highV: 250, minSec: 3, sagV: 50 } }));
  q.reload();
  feed([230, 205, 205, 205, 205, 230]);
  assert.deepEqual(events(), [{ type: "low", start: s(1), end: s(5), extremeV: 205 }]);
});

test("the active state is kept on the gateway for the SSE snapshot", () => {
  const { feed, gateway } = setup();
  feed([230, ...steady(190, 12)]);
  assert.equal(gateway.quality.active, true);
  assert.equal(gateway.quality.type, "low");
  assert.equal(gateway.quality.voltage, 190);
  feed([230], 13);
  assert.equal(gateway.quality, null);
});
