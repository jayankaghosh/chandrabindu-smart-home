// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { EnergyRecorder } = require("../device-gateway/src/energy.js");

const plug = (connected, raw) => ({
  connected,
  status: { cur_power: raw },
  meta: { id: "plug", functions: [{ code: "switch_1" }, { code: "cur_power", scale: 1 }] },
});
const panel = { connected: true, status: { switch_1: true }, meta: { id: "panel", functions: [{ code: "switch_1" }] } };

function setup(conn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "energy-"));
  const gateway = { connections: new Map([["plug", conn], ["panel", panel]]) };
  const rec = new EnergyRecorder(gateway, { dir, windowMs: 600_000 });
  const lines = () =>
    fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
  return { rec, lines, conn };
}

test("a steady 600 W for a whole 10-minute window records 100 Wh, once per window", () => {
  const { rec, lines } = setup(plug(true, 6000));
  const t0 = Date.UTC(2026, 11, 18, 10, 0, 0);
  for (let t = t0; t <= t0 + 600_000; t += 5_000) rec.sample(t);
  const out = lines();
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "plug");
  assert.equal(out[0].at, t0);
  assert.equal(out[0].wh, 100);
  assert.equal(out[0].avgW, 600);
  assert.equal(out[0].upSec, 600);
  assert.equal(out[0].seenSec, 600);
});

test("time the plug was unreachable counts as down, not as zero use", () => {
  const { rec, lines, conn } = setup(plug(true, 6000));
  const t0 = Date.UTC(2026, 11, 18, 10, 0, 0);
  for (let t = t0; t <= t0 + 600_000; t += 5_000) {
    conn.connected = t <= t0 + 300_000; // grid out halfway through
    rec.sample(t);
  }
  const [w] = lines();
  assert.equal(w.wh, 50);
  assert.equal(w.avgW, 600);
  assert.equal(w.upSec, 300);
  assert.equal(w.seenSec, 600);
});

test("a gateway start mid-window records only the part it saw", () => {
  const { rec, lines } = setup(plug(true, 6000));
  const t0 = Date.UTC(2026, 11, 18, 10, 0, 0);
  for (let t = t0 + 420_000; t <= t0 + 600_000; t += 5_000) rec.sample(t);
  const [w] = lines();
  assert.equal(w.seenSec, 180);
  assert.equal(w.upSec, 180);
  assert.equal(w.wh, 30);
});

test("each window also records voltage (average, lowest, highest) and peak power", () => {
  const conn = plug(true, 6000);
  conn.meta.functions.push({ code: "cur_voltage", scale: 1 });
  const { rec } = setup(conn);
  const dir = rec.dir;
  const t0 = Date.UTC(2026, 11, 18, 10, 0, 0);
  for (let t = t0; t <= t0 + 600_000; t += 5_000) {
    conn.status.cur_voltage = t < t0 + 300_000 ? 2300 : 2400; // 230 V then 240 V
    conn.status.cur_power = t === t0 + 100_000 ? 9000 : 6000; // one 900 W spike
    rec.sample(t);
  }
  const [w] = fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
  assert.equal(w.minV, 230);
  assert.equal(w.maxV, 240);
  assert.equal(w.avgV, 235);
  assert.equal(w.maxW, 900);
});

test("the plug losing and regaining its connection is logged with exact times", () => {
  const conn = plug(true, 6000);
  const { rec } = setup(conn);
  conn.lastSeenAt = Date.UTC(2026, 11, 18, 10, 0, 1);
  rec.onState({ deviceId: "plug", connected: false }, Date.UTC(2026, 11, 18, 10, 0, 5));
  rec.onState({ deviceId: "plug", connected: true }, Date.UTC(2026, 11, 18, 10, 30, 0));
  rec.onState({ deviceId: "panel", connected: false }, Date.UTC(2026, 11, 18, 10, 31, 0)); // not metered: ignored
  const ev = fs.readFileSync(path.join(rec.dir, "power-2026-12.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(ev, [
    { at: Date.UTC(2026, 11, 18, 10, 0, 1), id: "plug", up: false }, // from its last answer
    { at: Date.UTC(2026, 11, 18, 10, 30, 0), id: "plug", up: true },
  ]);
});
