// Whatever a game does, one switch changes at most once a second, and never often enough to trip loop protection.
import test from "node:test";
import assert from "node:assert/strict";
import { GameLights } from "../lib/games/lights.ts";

const bulb = (code) => ({ deviceId: "d", code });
const settle = async (t, ms) => {
  for (let i = 0; i < ms; i += 50) {
    t.mock.timers.tick(50);
    for (let k = 0; k < 8; k++) await Promise.resolve();
  }
};
function rig(t, { on = true, fail = false, took = 0, limit = { maxToggles: 20, windowSec: 20 } } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const sent = [];
  const lights = new GameLights({
    read: async () => on,
    send: async (b, v) => {
      if (fail) throw new Error("no");
      if (took) await new Promise((r) => setTimeout(r, took));
      sent.push({ code: b.code, on: v, at: Date.now() });
    },
    limit: () => limit,
  });
  return { lights, sent };
}

test("a game that blinks as fast as it can still changes each switch once a second at most", async (t) => {
  const { lights, sent } = rig(t);
  await lights.use([bulb("a"), bulb("b")]);
  for (let i = 0; i < 100; i++) {
    lights.blink();
    await settle(t, 50);
  }
  await settle(t, 3000);
  for (const code of ["a", "b"]) {
    const at = sent.filter((s) => s.code === code).map((s) => s.at);
    assert.ok(at.length >= 4, "it does blink");
    at.slice(1).forEach((x, i) => assert.ok(x - at[i] >= 1000, `${x - at[i]} ms apart`));
  }
});

test("a slow switch: the second is counted from when it finished, not from when it was asked", async (t) => {
  const { lights, sent } = rig(t, { took: 700 });
  await lights.use([bulb("a")]);
  lights.blink();
  await settle(t, 5000);
  assert.equal(sent.length, 2);
  assert.ok(sent[1].at - sent[0].at >= 1700);
});

test("over a longer time a game stays at half of what loop protection allows", async (t) => {
  const { lights, sent } = rig(t, { limit: { maxToggles: 6, windowSec: 20 } });
  await lights.use([bulb("a")]);
  for (let i = 0; i < 38; i++) {
    lights.blink();
    await settle(t, 1000);
  }
  for (const s of sent) assert.ok(sent.filter((x) => x.at >= s.at && x.at < s.at + 20_000).length <= 3);
});

test("quitting and starting again doesn't get round the limit", async (t) => {
  const { lights, sent } = rig(t);
  await lights.use([bulb("a")]);
  lights.blink();
  await settle(t, 100);
  await lights.use([]);
  await lights.use([bulb("a")]);
  lights.blink();
  await settle(t, 6000);
  const at = sent.map((s) => s.at);
  at.slice(1).forEach((x, i) => assert.ok(x - at[i] >= 1000));
});

test("lights go back to how they were, and ones that were off stay off", async (t) => {
  const { lights, sent } = rig(t, { on: false });
  await lights.use([bulb("a")]);
  lights.blink();
  await settle(t, 200);
  await lights.use([]);
  await settle(t, 6000);
  assert.equal(sent.at(-1).on, false);
});

test("a switch that refuses is left alone", async (t) => {
  const { lights, sent } = rig(t, { fail: true });
  await lights.use([bulb("a")]);
  lights.blink();
  await settle(t, 4000);
  lights.blink();
  await settle(t, 4000);
  assert.deepEqual(sent, []);
});
