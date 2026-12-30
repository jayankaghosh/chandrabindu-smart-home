import test from "node:test";
import assert from "node:assert/strict";
import number, { ROUNDS, TWISTS, makePuzzle } from "../lib/games/number.ts";
import { allowed, lines, sum, work } from "../lib/games/numberMath.ts";
import { kit, seeded } from "./gameKit.mjs";

const P = { numbers: [25, 4, 7, 3], target: 107, rule: "plain", gold: -1 };
const put = (k, p, answer = []) => Object.assign(k.state, { puzzle: { ...P, ...p }, answer });

test("sums stay whole and above nought, and each number is used once", () => {
  assert.equal(sum(3, "÷", 9), 3);
  assert.equal(sum(9, "÷", 2), null);
  assert.equal(sum(5, "-", 5), null);
  assert.equal(sum(3, "-", 9), 6);
  assert.equal(work(P, [[0, "×", 1], [4, "+", 2]]).value, 107);
  assert.equal(work(P, [[0, "×", 1], [0, "+", 2]]), null);
  assert.equal(work(P, [[0, "×", 0]]), null);
  assert.equal(work(P, [[0, "x", 1]]), null);
  assert.equal(work(P, []), null);
  assert.deepEqual(lines(P, [[2, "+", 3], [1, "×", 0]]), ["4 × 25 = 100"]);
  assert.deepEqual(lines(P, [[3, "-", 2]]), ["7 − 3 = 4"]);
});

test("every puzzle can be done, by its own rule", () => {
  for (const level of ["easy", "hard"]) for (const rule of ["plain", ...TWISTS]) for (let i = 0; i < 40; i++) {
    const r = seeded(i * 91 + 5), k = kit(number, ["a"], { random: r });
    const { puzzle, answer } = makePuzzle(k.ctx, rule, level), w = work(puzzle, answer);
    assert.equal(w.value, puzzle.target);
    assert.ok(allowed(puzzle, w), rule);
    assert.ok(!puzzle.numbers.includes(puzzle.target));
  }
});

test("the closest try is kept, hitting it ends your round, and quick is worth more", () => {
  const k = kit(number, ["a", "b", "c"], { random: seeded(2) });
  put(k);
  k.tap("a", "try", [[0, "×", 1]]);
  assert.equal(k.phone("a").best.off, 7);
  k.tap("a", "try", [[2, "+", 3]]);
  assert.equal(k.phone("a").best.off, 7);
  k.wait(1000);
  k.tap("a", "try", [[0, "×", 1], [4, "+", 2]]);
  assert.ok(k.phone("a").done);
  assert.equal(JSON.stringify(k.tv()).includes("25 × 4"), false);
  k.wait(60_000);
  k.tap("b", "try", [[0, "×", 1], [4, "+", 2]]);
  k.tap("c", "done");
  assert.equal(k.state.step, "play");
  k.tap("c", "try", [[0, "×", 1]]);
  k.tap("c", "done");
  k.ring();
  assert.equal(k.state.step, "show");
  assert.deepEqual(k.state.got, { a: 15, b: 12, c: 4 });
});

test("a try that breaks the round's rule doesn't count", () => {
  const k = kit(number, ["a"], { random: seeded(2) });
  put(k, { rule: "gold", gold: 3 });
  k.tap("a", "try", [[0, "×", 1], [4, "+", 2]]);
  assert.equal(k.phone("a").best, null);
  put(k, { rule: "notimes" });
  k.tap("a", "try", [[0, "×", 1]]);
  assert.equal(k.phone("a").best, null);
  put(k, { rule: "all" });
  k.tap("a", "try", [[0, "+", 1]]);
  assert.equal(k.phone("a").best, null);
  put(k, { rule: "few" });
  k.tap("a", "try", [[0, "×", 1], [4, "+", 2]]);
  k.ring();
  assert.equal(k.state.got.a, 17);
  for (const bad of [null, "x", [[0]], [[0, "+", 9]], [[-1, "+", 1]], [[0.5, "+", 1]], Array(9).fill([0, "+", 1])]) k.tap("a", "try", bad);
});

test("five rounds, a record on tricky, and people may come and go", () => {
  const k = kit(number, ["a", "b"], { random: seeded(2) });
  for (let i = 0; i < ROUNDS; i++) { k.tap("a", "try", k.state.answer); if (i === 1) k.come("c"); if (i === 2) k.leave("b"); k.ring(); if (k.state.step === "play") k.ring(); assert.equal(k.state.step, "show"); k.ring(); }
  assert.ok(k.done);
  assert.equal(k.tv().ranked[0], "a");
  assert.ok(k.record.score >= 50);
  assert.equal(new Set(k.state.rules).size, 5);
  const e = kit(number, ["a"], { how: { level: "easy" }, random: seeded(2) });
  e.leave("a");
  assert.ok(e.done);
});
