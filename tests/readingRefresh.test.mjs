// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import EventEmitter from "node:events";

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

test("the mains plug is always on the fast pace", async () => {
  let calls = 0;
  const c = connected(plug, async () => { calls++; c.lastSeenAt = Date.now(); return {}; });
  c.keepWatching = () => true;
  const stop = c.startReadingRefresh();
  await wait(55);
  stop();
  assert.ok(calls >= 4, `expected a refresh every tick, got ${calls}`);
});

test("the mains plug going silent has its socket dropped quickly", async () => {
  let disconnected = 0;
  const c = connected(plug, () => new Promise(() => {})); // never answers
  c.dev.disconnect = () => { disconnected++; };
  c.keepWatching = () => true;
  c.silentMs = 30; // stands in for 6.5 s
  c.lastSeenAt = Date.now();
  const stop = c.startReadingRefresh();
  await wait(70);
  stop();
  assert.equal(disconnected, 1, "the dead socket is dropped so the reconnect loop can check the plug");
});

// A socket that drops when disconnect() is called, answering refresh() as told.
function fakeDev(answers) {
  const d = new EventEmitter();
  d.refresh = () => (answers ? Promise.resolve({}) : new Promise(() => {}));
  d.disconnect = () => setImmediate(() => d.emit("disconnected"));
  return d;
}

function mainsLoop(reconnects) {
  const c = new DeviceConnection(plug);
  c.readingTickMs = 5;
  c.silentMs = 30; // stands in for 6.5 s
  c.retryMs = 1000;
  c.mainsAskMs = 10; // stands in for 2 s
  c.keepWatching = () => true;
  c.goodVersion = "3.4";
  const devs = [fakeDev(false), ...reconnects];
  c.connectOnce = async () => (devs.length ? devs.shift() : null);
  const states = [];
  c.on("state", (s) => states.push(s.connected));
  return { c, states };
}

test("a quiet mains plug that answers a fresh connection is not a power cut", async () => {
  const live = fakeDev(true);
  live.refresh = () => { c.lastSeenAt = Date.now(); return Promise.resolve({}); };
  const { c, states } = mainsLoop([live]);
  c.start();
  await wait(150);
  c.stop();
  assert.deepEqual(states, [true], "the plug still had power: no cut is recorded");
});

test("a quiet mains plug that refuses the first reconnect but answers a later one is not a power cut", async () => {
  const live = fakeDev(true);
  live.refresh = () => { c.lastSeenAt = Date.now(); return Promise.resolve({}); };
  const { c, states } = mainsLoop([null, null, live]); // it hasn't let go of the stuck socket yet
  c.recheckMs = 100;
  c.recheckGapMs = 5;
  c.start();
  await wait(200);
  c.stop();
  assert.deepEqual(states, [true]);
});

test("the mains plug closing its own socket is checked the same way, not taken as a power cut", async () => {
  const first = fakeDev(true);
  first.refresh = () => { c.lastSeenAt = Date.now(); return Promise.resolve({}); };
  const live = fakeDev(true);
  live.refresh = first.refresh;
  const { c, states } = mainsLoop([]);
  const devs = [first, null, live]; // the plug refuses the first reconnect, then answers
  c.connectOnce = async () => (devs.length ? devs.shift() : null);
  c.recheckMs = 100;
  c.recheckGapMs = 5;
  c.start();
  await wait(30);
  first.disconnect(); // the plug drops the connection by itself
  await wait(100);
  c.stop();
  assert.deepEqual(states, [true]);
});

test("a quiet mains plug that can't be reached again is a power cut", async () => {
  const { c, states } = mainsLoop([]); // every reconnect fails
  c.recheckMs = 50;
  c.recheckGapMs = 5;
  c.start();
  await wait(150);
  c.stop();
  assert.deepEqual(states, [true, false]);
});

test("an ordinary plug isn't dropped for being quiet", async () => {
  const states = [];
  const c = connected(plug, () => new Promise(() => {}));
  c.dev.disconnect = () => {};
  c.silentMs = 30;
  c.lastSeenAt = Date.now();
  c.on("state", (s) => states.push(s.connected));
  const stop = c.startReadingRefresh();
  await wait(70);
  stop();
  assert.deepEqual(states, []);
});

test("one missed answer from the mains plug is asked again, not taken as a power cut", async () => {
  const states = [];
  let calls = 0;
  const c = connected(plug, () => {
    calls++;
    if (calls === 1) return new Promise(() => {}); // the plug ignores this one request
    c.lastSeenAt = Date.now();
    return Promise.resolve({});
  });
  c.dev.disconnect = () => {};
  c.keepWatching = () => true;
  c.silentMs = 65; // stands in for 6.5 s
  c.mainsAskMs = 20; // stands in for 2 s: how long to wait for one answer
  c.lastSeenAt = Date.now();
  c.on("state", (s) => states.push(s.connected));
  const stop = c.startReadingRefresh();
  await wait(150);
  stop();
  assert.ok(calls >= 3, `expected the plug to be asked again, got ${calls} requests`);
  assert.deepEqual(states, [], "still connected: the power never went");
});

test("a connect attempt that times out half-way closes its socket", async () => {
  const TuyAPI = createRequire(import.meta.url)("../device-gateway/node_modules/tuyapi");
  const real = TuyAPI.prototype.connect;
  let socket;
  TuyAPI.prototype.connect = function () {
    socket = { destroyed: false, destroy() { this.destroyed = true; } };
    this.client = socket; // the TCP socket is open but the handshake never finishes
    return new Promise(() => {});
  };
  try {
    const c = new DeviceConnection({ ...plug, ip: "192.0.2.1" });
    const dev = await c.connectOnce("3.4", 20);
    assert.equal(dev, null);
    assert.ok(socket.destroyed, "the half-open socket would hold the plug's one connection slot");
  } finally {
    TuyAPI.prototype.connect = real;
  }
});
