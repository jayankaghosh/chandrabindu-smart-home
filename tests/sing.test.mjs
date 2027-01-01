// Hit the note: the voice is heard right, and the ball only gets through a hole on its note.
import test from "node:test";
import assert from "node:assert/strict";
import sing, { DO, FITS, GAP, NEAR, near } from "../lib/games/sing.ts";
import { secure } from "../lib/games/catalog.ts";
import { pitch } from "../components/games/sing/pitch.ts";
import { kit, seeded } from "./gameKit.mjs";

const voice = (m, rate, shape) => { const f = 440 * 2 ** ((m - 69) / 12), x = new Float32Array(2048), r = seeded(m); for (let i = 0; i < 2048; i++) { shape.forEach((a, h) => { x[i] += 0.08 * a * Math.sin((2 * Math.PI * f * (h + 1) * i) / rate + h); }); x[i] += (r() - 0.5) * 0.02; } return x; };
/** Sings for `ms`; `what` gives the note for the next hole. */
function hum(k, id, ms, what) { for (let t = 0; t < ms && k.state.run?.id === id; t += 80) { k.wait(80); const r = k.state.run; k.tap(id, "sing", { t: k.ctx.now(), m: what(k.state.course[Math.min(r.n, 7)], r) }); } }
const begin = (k, id) => { k.tap(id, "go"); k.wait(GAP); };

test("low and high voices are heard within a third of a half tone, noise and silence aren't", () => {
  for (const rate of [44100, 48000]) for (let m = 41; m <= 81; m++) for (const shape of [[1], [1, 0.6, 0.4, 0.3], [0.25, 1, 0.7, 0.5], [0.1, 0.5, 1, 0.3, 0.2]]) {
    const p = pitch(voice(m, rate, shape), rate);
    assert.ok(p !== null && Math.abs(p - m) < 0.35, `${m} ${shape}: ${p}`);
  }
  const r = seeded(3);
  assert.equal(pitch(Float32Array.from({ length: 2048 }, () => (r() - 0.5) * 0.3), 48000), null);
  assert.equal(pitch(new Float32Array(2048), 48000), null);
});

test("a note counts in any octave, and a wrong one stays wrong", () => {
  for (const hole of [0, 2, 4, 5, 7, 9, 11, 12]) for (const by of [-24, -12, 0, 12]) assert.equal(near(DO + hole + by, hole), hole);
  for (const hole of [0, 5, 12]) for (let m = 40; m < 84; m++) { const s = near(m, hole); assert.ok(s >= -2 && s <= 14); if ((m - DO - hole) % 12) assert.ok(Math.abs(s - hole) >= 1); }
});

test("the right notes go straight through, a deep voice as quickly as a high one", () => {
  const went = [-24, 0].map((by) => { const k = kit(sing, ["a"], { how: { kind: "up" } }); begin(k, "a"); hum(k, "a", 30_000, (h) => DO + h + by); return k.state.ended; });
  assert.ok(went[0].ms > 7_000 && went[0].ms < 11_000, String(went[0].ms));
  assert.deepEqual(went[0], went[1]);
});

test("a wrong note hits the plank, goes back a little, and may try again", () => {
  const k = kit(sing, ["a"]);
  begin(k, "a");
  hum(k, "a", 1_700, () => DO + 4);
  let r = k.state.run;
  while (!r.hits) hum(k, "a", 80, () => DO + 4);
  hum(k, "a", 480, () => DO + 4);
  assert.ok(r.x < -NEAR - 0.2 && r.x > -NEAR - 0.7, String(r.x));
  assert.equal(r.n, 0);
  hum(k, "a", 2_500, (h) => DO + h);
  assert.ok(r.n >= 1);
  for (const [, x, y] of r.trail) if (Math.abs(x - Math.round(x)) < NEAR - 0.02 && x < 7.4 && x > -0.3) assert.ok(Math.abs(y - k.state.course[Math.round(x)]) <= FITS + 0.01, "never inside a plank beside its hole");
});

test("nothing heard: it sinks, and a phone that has gone ends the turn", () => {
  const k = kit(sing, ["a", "b"]);
  const first = k.state.queue[0];
  begin(k, first);
  hum(k, first, 1_000, () => DO + 7);
  const y = k.state.run.y;
  hum(k, first, 1_000, () => null);
  assert.ok(k.state.run.y < y - 2);
  k.ring();
  assert.equal(k.state.step, "next");
  assert.deepEqual([k.state.ended.id, k.state.ended.ms], [first, null]);
});

test("the quickest wins, and only a quicker one is a record", () => {
  const k = kit(sing, ["a", "b", "c"], { how: { kind: "up" } });
  const [x, y, z] = k.state.queue;
  begin(k, x); hum(k, x, 60_000, (h, r) => (r.t % 2000 < 900 ? DO + h : DO + h + 3));
  const slow = k.record.score;
  begin(k, y); hum(k, y, 60_000, (h) => DO + h);
  assert.ok(k.record.score < slow && k.state.broke);
  begin(k, z); hum(k, z, 3_000, (h) => DO + h); k.tap(z, "stop");
  assert.deepEqual(k.tv().ranked, [y, x, z]);
  const was = k.record.score;
  k.ring();
  assert.ok(k.done);
  const again = kit(sing, ["a"], { last: k.state });
  assert.equal(again.state.kind, "up");
  assert.equal(was, k.record.score);
});

test("who doesn't come is asked once more, and the game still ends", () => {
  const k = kit(sing, ["a", "b"]);
  for (let i = 0; i < 4; i++) { assert.equal(k.state.step, "next"); k.ring(); }
  assert.ok(k.done);
});

test("a surprise course can be sung: eight holes, no note twice running, no big jumps", () => {
  for (let i = 1; i < 60; i++) {
    const c = kit(sing, ["a"], { how: { kind: "new" }, random: seeded(i * 77) }).state.course;
    assert.equal(c.length, 8);
    c.slice(1).forEach((n, j) => assert.ok(n !== c[j] && Math.abs(n - c[j]) <= 5));
  }
});

test("a pause costs no time, latecomers join, and leaving in the middle hands over", () => {
  const k = kit(sing, ["a", "b"]);
  const [x, y] = k.state.queue;
  begin(k, x); hum(k, x, 1_000, (h) => DO + h);
  const had = k.state.run.t - k.state.run.t0;
  k.back(60_000);
  hum(k, x, 80, (h) => DO + h);
  assert.ok(k.state.run.t - k.state.run.t0 <= had + 100);
  k.come("z");
  k.leave(x);
  assert.deepEqual([k.state.step, ...k.state.queue], ["next", y, "z"]);
  assert.equal(k.phone("z").ahead, 1);
  k.tap("z", "sing", { t: k.ctx.now(), m: 60 }); k.tap(y, "sing", "rubbish");
});

test("only the hub's own address turns into https", () => {
  assert.equal(secure("http://192.168.68.68/play"), "https://192.168.68.68/play");
  assert.equal(secure("http://192.168.68.68"), "https://192.168.68.68");
  for (const same of ["http://localhost:3000/play", "https://hub/play"]) assert.equal(secure(same), same);
});

test("a phone that wasn't heard for a while isn't flown on its last note", () => {
  const k = kit(sing, ["a"]);
  begin(k, "a"); hum(k, "a", 1_500, (h) => DO + h);
  const { n } = k.state.run;
  k.wait(8_000); k.tap("a", "sing", { t: k.ctx.now(), m: DO + 2 });
  assert.ok(k.state.run.n <= n + 1);
});
