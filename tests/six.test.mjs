import test from "node:test";
import assert from "node:assert/strict";
import six, { BOWLERS, KINDS, WINDOWS } from "../lib/games/six.ts";
import { kit, seeded } from "./gameKit.mjs";

/** Bowls this ball instead of the one that came up. */
const set = (k, b) => Object.assign(k.state.ball, { kind: "fast", from: 0, line: 0, wide: false, gold: false, field: [-1], ...b });
/** Taps `off` ms from when the ball is seen to meet the bat. */
function tap(k, off, dir = 0, id = k.state.now.id) {
  const b = k.state.ball;
  k.wait(b.t0 + b.ms + k.state.lag + off - k.ctx.now());
  k.tap(id, "swing", { at: k.ctx.now(), dir });
}
const bat = (k, balls) => { k.ring(); for (const [off, dir, b] of balls) { set(k, b); off === null ? k.ring() : tap(k, off, dir); k.ring(); } };

test("how well it goes is when you tap, and a fielder in the way matters", () => {
  const k = kit(six, ["a"], { random: seeded(3) });
  k.ring();
  const go = (off, dir, b) => { k.state.now.outs = 0; k.state.now.bowled = 0; set(k, b); tap(k, off, dir); const h = k.state.hit; k.ring(); return [h.how, h.runs, h.out]; };
  assert.deepEqual(go(10, 0), ["six", 6, null]);
  assert.deepEqual(go(-10, 0, { field: [0, 1] }), ["six", 6, null]);
  assert.deepEqual(go(WINDOWS[1] - 1, 0), ["four", 4, null]);
  assert.deepEqual(go(WINDOWS[1] - 1, 0, { field: [0] }), ["one", 1, null]);
  assert.deepEqual(go(-WINDOWS[2] + 1, 0), ["two", 2, null]);
  assert.deepEqual(go(-WINDOWS[2] + 1, 0, { field: [0] }), ["stopped", 0, "caught"]);
  assert.deepEqual(go(WINDOWS[3] - 1, 0), ["edge", 1, null]);
  assert.deepEqual(go(-300, 0), ["missed", 0, "bowled"]);
  assert.deepEqual(go(-300, 0, { line: 1 }), ["missed", 0, null]);
  assert.deepEqual(go(10, 0, { gold: true }), ["six", 12, null]);
  // Across the line there is less room.
  assert.deepEqual(go(45, 1, { line: -1 }), ["four", 4, null]);
});

test("a TV that shows its picture late stops counting against the batter", () => {
  for (const late of [30, 150, 220]) {
    const k = kit(six, ["a"], { random: seeded(3) }), got = [];
    k.state.lag = 80;
    k.ring();
    for (let i = 0; i < 6; i++) {
      Object.assign(k.state.now, { outs: 0, bowled: 0 });
      set(k);
      const b = k.state.ball;
      // Steady hands: a little either side of when the ball is seen to arrive.
      k.wait(b.t0 + b.ms + late + [12, -15, 8, -10, 14, -6][i] - k.ctx.now());
      k.tap("a", "swing", { at: k.ctx.now(), dir: 0 });
      got.push(k.state.hit.how);
      k.ring();
    }
    assert.deepEqual(got.slice(3), ["six", "six", "six"], `${late} ms: ${got}`);
  }
});

test("a wild swing teaches nothing, and a new game remembers the TV", () => {
  const k = kit(six, ["a"], { random: seeded(3) });
  k.ring();
  const was = k.state.lag = 80;
  set(k); tap(k, -400); k.ring();
  assert.equal(k.state.lag, was);
  set(k); tap(k, 60);
  assert.ok(k.state.lag > was);
  assert.equal(kit(six, ["b"]).state.lag, k.state.lag);
});

test("a wide is a free run if it is left alone, and is bowled again", () => {
  const k = kit(six, ["a"], { random: seeded(3) });
  k.ring();
  set(k, { line: 1, wide: true });
  k.ring();
  assert.deepEqual([k.state.hit.how, k.state.now.runs, k.state.now.bowled], ["wide", 1, 0]);
  k.ring();
  set(k, { line: 1, wide: true });
  tap(k, 0, 1);
  assert.deepEqual([k.state.hit.how, k.state.now.runs, k.state.now.bowled], ["missed", 1, 1]);
});

test("six balls, two wickets, and only tricky bowling makes a record", () => {
  const all = Array(6).fill([0, 0]);
  const k = kit(six, ["a"], { random: seeded(5) });
  bat(k, all);
  assert.equal(k.state.best.a, 36);
  assert.ok(k.done);
  assert.equal(k.record.score, 36);
  const out = kit(six, ["a"], { random: seeded(5) });
  bat(out, [[0, 0], [null], [null]]);
  assert.ok(out.done && out.state.ended.out);
  const easy = kit(six, ["a"], { how: { level: "easy" }, random: seeded(5) });
  bat(easy, all);
  assert.equal(easy.record, undefined);
});

test("taps during the run-up, twice, late or by someone else count for nothing", () => {
  const k = kit(six, ["a", "b"], { random: seeded(3) });
  k.ring();
  const me = k.state.now.id, other = me === "a" ? "b" : "a";
  set(k);
  k.tap(me, "swing", { at: k.ctx.now(), dir: 0 });
  assert.equal(k.state.step, "ball");
  tap(k, 0, 0, other);
  k.tap(me, "swing", { at: k.ctx.now(), dir: 7 });
  k.tap(me, "swing", null);
  assert.equal(k.state.step, "ball");
  k.tap(me, "swing", { at: k.ctx.now(), dir: 1 });
  const runs = k.state.now.runs;
  k.tap(me, "swing", { at: k.ctx.now(), dir: 0 });
  assert.equal(k.state.now.runs, runs);
});

test("a tie gets a super over, a pause moves the ball, and leaving hands over", () => {
  const k = kit(six, ["a", "b"], { random: seeded(9) });
  bat(k, Array(6).fill([0, 0])); bat(k, Array(6).fill([0, 0]));
  assert.ok(k.state.tie && !k.done);
  bat(k, Array(3).fill([0, 0])); bat(k, [[null], [null]]);
  assert.ok(k.done);
  assert.equal(k.tv().ranked.length, 2);
  const p = kit(six, ["a", "b", "c"], { random: seeded(9) });
  p.ring();
  const t = p.state.ball.t0, id = p.state.now.id;
  p.back(5000);
  assert.equal(p.state.ball.t0, t + 5000);
  p.leave(id);
  assert.equal(p.state.step, "next");
  for (const x of p.players) p.leave(x);
  assert.ok(p.done);
});

test("the bowling keeps changing", () => {
  const seen = new Set();
  for (let i = 0; i < 60; i++) { const k = kit(six, ["a"], { random: seeded(i * 131 + 7) }); k.ring(); const b = k.state.ball; seen.add(`${b.kind} ${b.line} ${b.field.length} ${b.wide}`); assert.ok(KINDS[b.kind] && BOWLERS[k.state.bowler].kinds.includes(b.kind)); }
  assert.ok(seen.size > 20, String(seen.size));
});

test("never more than two wides in one turn", () => {
  let most = 0;
  for (let i = 0; i < 40; i++) {
    const k = kit(six, ["a"], { random: seeded(i * 77 + 5) });
    k.ring();
    for (let b = 0; b < 40 && k.state.step !== "end"; b++) { k.ring(); most = Math.max(most, (k.state.now?.marks ?? []).filter((m) => m === "wd").length); }
  }
  assert.equal(most, 2);
});
