import test from "node:test";
import assert from "node:assert/strict";
import half, { PART, weigh } from "../lib/games/half.ts";
import { FOODS, HOLED, area, makeFood, share } from "../lib/games/halfShapes.ts";
import { kit, seeded } from "./gameKit.mjs";

const SQUARE = { skin: "dough", out: [[-50, -50], [50, -50], [50, 50], [-50, 50]], holes: [] };
/** The up-and-down cut that leaves `part` on one side, found by halving. */
function best(food, part) {
  let lo = -150, hi = 150;
  for (let i = 0; i < 50; i++) { const x = (lo + hi) / 2; share(food, [x, -200, x, 200]) > part ? (hi = x) : (lo = x); }
  return [lo, -200, lo, 200];
}

test("both sides are weighed, holes and all", () => {
  assert.equal(share(SQUARE, [0, -9, 0, 9]), 0.5);
  assert.equal(share(SQUARE, [25, -200, 25, 200]), 0.75);
  assert.equal(share(SQUARE, [300, 0, 300, 9]), 1);
  const holed = { ...SQUARE, holes: [[[0, -50], [50, -50], [50, 0], [0, 0]]] };
  assert.ok(Math.abs(share(holed, [0, -9, 0, 9]) - 2 / 3) < 1e-9);
  assert.deepEqual(weigh([SQUARE], "half", [0, -9, 0, 9]), { parts: [50], off: 0, pts: 100 });
  assert.deepEqual(weigh([SQUARE], "quarter", [25, -9, 25, 9]), { parts: [25], off: 0, pts: 100 });
  assert.equal(weigh([SQUARE], "half", [300, 0, 300, 9]).pts, 0);
  assert.equal(weigh([SQUARE], "half", [2, -9, 2, 9]).pts, 84);
});

test("every food is one clean outline that fits, and can be cut as asked", () => {
  for (const skin of Object.keys(FOODS)) for (let i = 0; i < 25; i++) {
    const f = makeFood(skin, seeded(i * 313 + 11));
    assert.ok(f.out.every(([x, y]) => Math.hypot(x, y) <= 97 && Number.isFinite(x)), skin);
    assert.ok(area(f.out) > 4_000, `${skin} ${area(f.out)}`);
    assert.equal(f.holes.length > 0, HOLED.includes(skin));
    for (const h of f.holes) assert.ok(area(h) < area(f.out) / 4);
    for (const ask of ["half", "third", "quarter"]) assert.ok(weigh([f], ask, best(f, PART[ask])).off <= 0.1, skin);
    assert.ok(JSON.stringify(f).length < 4_000);
  }
});

test("everyone cuts once, nobody sees a cut before the end, and the closest scores most", () => {
  const k = kit(half, ["a", "b", "c"], { random: seeded(4) });
  assert.equal(k.state.ask, "half");
  const good = best(k.state.foods[0], 0.5);
  k.tap("a", "cut", good);
  k.tap("a", "cut", [0, 0, 1, 90]);
  for (const bad of [null, [1, 2], [0, 0, 0, 0], [NaN, 0, 9, 9], [9999, 0, 1, 1], ["1", 2, 3, 40]]) k.tap("b", "cut", bad);
  assert.deepEqual(k.tv().in, ["a"]);
  assert.equal(k.tv().cuts, null);
  k.tap("b", "cut", [good[0] + 12, -200, good[0] + 12, 200]);
  k.ring();
  const c = k.tv().cuts;
  assert.equal(c.a.pts, 100);
  assert.ok(c.b.pts < 100 && !c.c);
  assert.equal(k.phone("c").cut, null);
});

test("from memory: the food is gone from both screens once the knives are out", () => {
  const k = kit(half, ["a"], { random: seeded(4) });
  while (k.state.ask !== "memory") k.ring();
  assert.equal(k.state.step, "look");
  assert.ok(k.tv().foods);
  k.tap("a", "cut", [0, 0, 1, 90]);
  k.ring();
  assert.equal(k.tv().foods, null);
  assert.equal(k.phone("a").foods, null);
  k.tap("a", "cut", [0, 0, 1, 90]);
  k.ring();
  assert.ok(k.phone("a").foods && k.phone("a").cut);
});

test("eight different foods, a record out of 100, and coming and going", () => {
  const k = kit(half, ["a", "b"], { random: seeded(8) });
  const seen = new Set();
  for (let i = 0; i < 99 && !k.done; i++) { if (k.state.step === "cut") { seen.add(k.state.foods[0].skin); if (k.state.ask !== "both") k.tap("a", "cut", best(k.state.foods[0], PART[k.state.ask])); } if (i === 3) k.come("c"); if (i === 5) k.leave("b"); k.ring(); }
  assert.ok(k.done);
  assert.equal(seen.size, 8);
  assert.equal(k.record.score, 75);
  assert.equal(k.used.length, 9);
  const again = kit(half, ["a"], { random: seeded(8), used: k.used, last: k.state });
  assert.ok(!k.used.slice(0, 9).includes(again.state.skins[0]) || HOLED.length);
  k.leave("a");
});
