// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { DeviceConnection } = createRequire(import.meta.url)("../device-gateway/src/connection.js");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fn = (code, dpId, type = "Integer") => ({ code, dpId, type, name: code });
const plug = { id: "p", key: "k".repeat(16), functions: [fn("switch_1", 1, "Boolean"), fn("add_ele", 17), fn("cur_current", 18), fn("cur_power", 19), fn("cur_voltage", 20), fn("power_coe", 24)] };
const panel = { id: "s", key: "k".repeat(16), functions: [fn("switch_1", 1, "Boolean"), fn("switch_2", 2, "Boolean")] };

function connected(meta, refresh) {
  const c = new DeviceConnection(meta);
  c.readingTickMs = 10; // stands in for 1 s
  c.readingSlowMs = 40; // stands in for 5 s
  c.readingWatchMs = 50; // how long one "watch" keeps the fast pace
  c.dev = { refresh };
  c.connected = true;
  return c;
}

test("a plug is asked to re-measure its readings on a timer", async () => {
  const calls = [];
  const c = connected(plug, async (o) => { calls.push(o.requestedDPS); return {}; });
  const stop = c.startReadingRefresh();
  await wait(90);
  stop();
  const n = calls.length;
  assert.ok(n >= 2, `expected repeated refreshes, got ${n}`);
  assert.deepEqual(calls[0], [17, 18, 19, 20]);
  await wait(60);
  assert.equal(calls.length, n, "stopped means no more refreshes");
});

test("a switch panel with no readings is never asked", async () => {
  let calls = 0;
  const c = connected(panel, async () => { calls++; return {}; });
  const stop = c.startReadingRefresh();
  await wait(70);
  stop();
  assert.equal(calls, 0);
});

test("a slow reply doesn't pile up refresh requests", async () => {
  let calls = 0;
  const c = connected(plug, () => { calls++; return new Promise(() => {}); });
  const stop = c.startReadingRefresh();
  await wait(90);
  stop();
  assert.equal(calls, 1);
});

test("while a popup watches, readings refresh every tick, then drop back to the slow pace", async () => {
  let calls = 0;
  const c = connected(plug, async () => { calls++; return {}; });
  const stop = c.startReadingRefresh();
  c.watchReadings();
  await wait(45);
  const fast = calls;
  assert.ok(fast >= 3, `expected the fast pace while watched, got ${fast}`);
  await wait(60); // the watch has lapsed
  const before = calls;
  await wait(45);
  stop();
  assert.ok(calls - before <= 2, `expected the slow pace after the watch lapsed, got ${calls - before}`);
});
