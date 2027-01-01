import test from "node:test";
import assert from "node:assert/strict";
import six, { BOWLERS, KINDS, LEAD, OVERS, WICKETS, WINDOWS } from "../lib/games/six.ts";
import { kit as room, seeded } from "./gameKit.mjs";

/** One over each, unless it says otherwise. */
const kit = (game, players, o = {}) => room(game, players, { ...o, how: { innings: false, ...o.how } });

/** Bowls this ball instead of the one that came up. */
const set = (k, b) => Object.assign(k.state.ball, { kind: "fast", from: 0, line: 0, ...b });
/** Presses `off` ms from when it should be. */
function tap(k, off, dir = 0, id = k.state.now.id) {
  const b = k.state.ball;
  k.wait(b.t0 + b.ms - LEAD + k.state.lag + off - k.ctx.now());
  k.tap(id, "swing", { at: k.ctx.now(), dir });
}
const bat = (k, balls) => { k.ring(); for (const [off, dir, b] of balls) { set(k, b); off === null ? k.ring() : tap(k, off, dir); k.ring(); } };

test("when you press is how far it goes, and the wrong side costs", () => {
  const k = kit(six, ["a"], { random: seeded(3) });
  k.ring();
  const go = (off, dir, b) => { Object.assign(k.state.now, { outs: 0, bowled: 0 }); k.state.lag = 80; set(k, b); off === null ? k.ring() : tap(k, off, dir); const h = k.state.hit; k.ring(); return [h.how, h.runs, h.out]; };
  const each = (dir, line) => [10, -WINDOWS[1] + 1, WINDOWS[2] - 1, -WINDOWS[3] + 1].map((off) => go(off, dir, { line }).slice(1).map((x) => x ?? "").join(""));
  assert.deepEqual(each(0, 0), ["6", "4", "2", "1"]);
  assert.deepEqual(each(1, 1), ["6", "4", "2", "1"]);
  assert.deepEqual(each(0, 1), ["4", "2", "1", "0caught"]);
  assert.deepEqual(each(-1, 1), ["2", "1", "0", "0caught"]);
  assert.deepEqual(go(-290, 0), ["missed", 0, "bowled"]);
  assert.deepEqual(go(-290, 1, { line: 1 }), ["missed", 0, null]);
  assert.deepEqual(go(null, 0), ["left", 0, "bowled"]);
  assert.deepEqual(go(null, 0, { line: 1 }), ["left", 0, null]);
});

test("the bat gets there when the ball does", () => {
  const k = kit(six, ["a"], { random: seeded(3) });
  k.ring(); k.state.lag = 0; set(k); tap(k, 0);
  const { ball: b, hit: h } = k.state;
  assert.equal(h.at, b.t0 + b.ms);
  assert.equal(h.at - h.tap, LEAD);
});

test("relaxed: nobody is caught", () => {
  const k = kit(six, ["a"], { how: { level: "easy" }, random: seeded(3) });
  k.ring(); set(k, { line: -1 }); tap(k, -290, 1);
  assert.deepEqual([k.state.hit.runs, k.state.hit.out], [0, null]);
});

test("the long one: twelve overs between everyone, a new batter every over, one score", () => {
  const k = room(six, ["a", "b", "c"], { random: seeded(5) }), order = [];
  assert.ok(k.state.innings);
  for (let o = 0; o < OVERS; o++) { k.ring(); order.push(k.state.now.id); for (let i = 0; i < 6; i++) { set(k); tap(k, 0, 0); k.ring(); } }
  assert.ok(k.done);
  assert.deepEqual(order.slice(0, 3).sort(), ["a", "b", "c"]);
  assert.deepEqual(order.slice(3, 6), order.slice(0, 3));
  assert.deepEqual(k.state.team, { runs: 432, outs: 0, balls: 72 });
  assert.deepEqual(Object.values(k.state.best), [144, 144, 144]);
  assert.equal(k.record.long.score, 432);
  assert.equal(k.tv().record.score, 432);
  // The record for one over is another.
  assert.equal(kit(six, ["a"], { random: seeded(5) }).state.record, null);
});

test("the long one ends with the tenth wicket, and goes on when somebody leaves", () => {
  const k = room(six, ["a", "b"], { random: seeded(5) });
  k.ring();
  const first = k.state.now.id;
  set(k); tap(k, 0, 0); k.ring();
  k.leave(first);
  assert.equal(k.state.best[first], 6);
  k.ring();
  for (let i = 0; i < WICKETS; i++) { assert.ok(!k.done); if (k.state.step === "next") k.ring(); set(k); k.ring(); k.ring(); }
  assert.ok(k.done);
  assert.deepEqual([k.state.team.outs, k.state.team.runs], [10, 6]);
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
      k.wait(b.t0 + b.ms - LEAD + late + [12, -15, 8, -10, 14, -6][i] - k.ctx.now());
      k.tap("a", "swing", { at: k.ctx.now(), dir: 0 });
      got.push(k.state.hit.runs);
      k.ring();
    }
    assert.deepEqual(got.slice(3), [6, 6, 6], `${late} ms: ${got}`);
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
  for (let i = 0; i < 60; i++) { const k = kit(six, ["a"], { random: seeded(i * 131 + 7) }); k.ring(); const b = k.state.ball; seen.add(`${b.kind} ${b.from} ${b.line}`); assert.ok(KINDS[b.kind] && BOWLERS[k.state.bowler].kinds.includes(b.kind)); }
  assert.ok(seen.size > 14, String(seen.size));
});


test("a record nobody could beat any more is let go", () => {
  const k = kit(six, ["a"], { random: seeded(5) });
  k.record = { score: 48, name: "Old", at: 1 };
  const again = six.start(k.ctx, undefined, { innings: false });
  assert.equal(six.tv(again, k.ctx).record, null);
});
