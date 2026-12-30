import test from "node:test";
import assert from "node:assert/strict";
import tambola, { makeTicket, PRIZES } from "../lib/games/tambola.ts";
import { kit, seeded } from "./gameKit.mjs";

test("every ticket is a real one: 15 numbers, five to a row, each in its own column and in order", () => {
  const k = kit(tambola, ["a", "b", "c"], { random: seeded(7) });
  for (let i = 0; i < 2000; i++) {
    const t = makeTicket(k.ctx);
    for (const row of t) assert.equal(row.filter(Boolean).length, 5);
    for (let c = 0; c < 9; c++) {
      const col = t.map((r) => r[c]).filter(Boolean);
      assert.ok(col.length >= 1);
      assert.deepEqual(col, [...new Set(col)].sort((a, b) => a - b));
      for (const n of col) assert.equal(Math.min(8, Math.floor(n / 10)), c);
    }
  }
});

const callUntil = (k, nums) => { while (!nums.every((n) => k.state.called.includes(n))) k.ring(); };

test("only a called number can be marked, and a line needs every mark", () => {
  const k = kit(tambola, ["a", "b", "c"], { random: seeded(11) });
  const top = k.phone("a").ticket[0].filter(Boolean);
  k.tap("a", "mark", top[0]);
  assert.deepEqual(k.phone("a").marks, []);
  callUntil(k, top);
  for (const n of top.slice(1)) k.tap("a", "mark", n);
  k.tap("a", "claim", "top");
  assert.equal(k.tv().won.top, undefined);
  assert.equal(k.tv().claim.ok, false);
  // Wrong: out for the next number, back for the one after.
  k.tap("a", "mark", top[0]);
  k.tap("a", "claim", "top");
  assert.equal(k.tv().won.top, undefined);
  k.ring();
  assert.equal(k.phone("a").barred, 1);
  k.tap("a", "claim", "top");
  assert.equal(k.tv().won.top, undefined);
  k.ring();
  k.tap("a", "claim", "top");
  assert.equal(k.tv().won.top, "a");
  assert.equal(k.blinks, 1);
});

test("the first to claim gets it, and a full house ends the game", () => {
  const k = kit(tambola, ["a", "b", "c"], { random: seeded(5) });
  for (const id of ["a", "b"]) callUntil(k, k.phone(id).ticket.flat().filter(Boolean));
  for (const id of ["a", "b"]) for (const n of k.phone(id).ticket.flat()) k.tap(id, "mark", n);
  k.tap("b", "claim", "five");
  k.tap("a", "claim", "five");
  assert.equal(k.tv().won.five, "b");
  k.tap("a", "claim", "full");
  assert.ok(k.done);
  assert.equal(k.tv().how, "full");
  assert.deepEqual(k.tv().scores, { b: 2, a: 6 });
  const again = kit(tambola, ["a", "b", "c"], { last: k.state });
  assert.deepEqual(again.state.scores, { b: 2, a: 6 });
  assert.equal(again.state.called.length, 0);
});

test("all ninety are called once, then there is time to claim, then it is over", () => {
  const k = kit(tambola, ["a", "b", "c"]);
  for (let i = 0; i < 90; i++) k.ring();
  assert.equal(new Set(k.state.called).size, 90);
  assert.ok(!k.done);
  k.ring();
  assert.equal(k.tv().how, "out");
  k.tap("a", "claim", "five");
  assert.deepEqual(k.tv().won, {});
});

test("nobody's ticket is on the TV, and a player who leaves takes theirs along", () => {
  const k = kit(tambola, ["a", "b", "c"]);
  assert.ok(!JSON.stringify(k.tv()).includes("ticket"));
  k.leave("a");
  assert.ok(!k.done);
  k.leave("b");
  assert.equal(k.tv().how, "short");
  assert.equal(PRIZES.length, 5);
});
