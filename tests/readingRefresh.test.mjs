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
  c.readingRefreshMs = 20;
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
