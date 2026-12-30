import test from "node:test";
import assert from "node:assert/strict";
import bomb, { order, pagesOf } from "../lib/games/bomb.ts";
import { COLUMNS, rightDial, rightWire } from "../lib/games/bombManual.ts";
import { kit, seeded } from "./gameKit.mjs";

test("the wires follow the manual, word for word", () => {
  const is = (wires, serial, n) => assert.equal(rightWire(wires.split(" "), serial), n, wires);
  is("blue white black", "KOL 7", 1);
  is("red white blue", "KOL 7", 2);
  is("red blue red white", "KOL 7", 2);
  is("red blue red white", "KOL 4", 0);
  is("blue blue white white", "KOL 7", 0);
  is("red blue yellow blue white", "KOL 7", 3);
  is("blue red blue white white", "KOL 7", 2);
  is("red red yellow white white", "KOL 7", 0);
  is("blue blue blue white red", "KOL 7", 3);
});

test("any four pictures of a column belong to that column alone", () => {
  for (const c of COLUMNS) {
    assert.equal(new Set(c).size, 6);
    for (let skip = 0; skip < 6; skip++) for (let two = skip + 1; two < 6; two++) {
      const four = c.filter((_, i) => i !== skip && i !== two);
      assert.equal(COLUMNS.filter((x) => four.every((p) => x.includes(p))).length, 1);
    }
  }
});

const solveAll = (k) => {
  const s = k.state, d = s.defuser;
  k.tap(d, "cut", rightWire(s.wires, s.serial));
  for (const p of order(s.pictures)) k.tap(d, "press", p);
  k.tap(d, "dial", rightDial(s.lamp));
};

test("every bomb can be solved, and the next is harder with someone else at the cutters", () => {
  let last;
  for (let i = 0; i < 300; i++) {
    const k = kit(bomb, ["a", "b", "c"], { last, random: seeded(i + 1) });
    assert.ok(rightDial(k.state.lamp) >= 1 && rightDial(k.state.lamp) <= 6);
    if (last) assert.notEqual(k.state.defuser, last.defuser);
    k.tap(k.state.defuser, "light");
    solveAll(k);
    assert.equal(k.state.step, "safe");
    assert.ok(k.done);
    last = k.state;
  }
  assert.equal(last.level, 4);
  assert.equal(last.beaten, 300);
});

test("three mistakes or no time left, and it goes off", () => {
  const k = kit(bomb, ["a", "b"], { random: seeded(9) });
  k.ring();
  const d = k.state.defuser, wrong = [1, 2, 3, 4, 5, 6].filter((n) => n !== rightDial(k.state.lamp));
  for (const n of wrong.slice(0, 2)) k.tap(d, "dial", n);
  assert.equal(k.state.step, "live");
  k.tap(d, "dial", wrong[2]);
  assert.equal(k.state.step, "boom");
  const j = kit(bomb, ["a", "b"], { last: k.state });
  assert.equal(j.state.level, 0);
  j.ring();
  j.ring();
  assert.equal(j.state.why, "time");
});

test("only the defuser can touch it, the phones say no more than they should, and every page is held by someone", () => {
  for (const n of [2, 3, 4, 6]) {
    const k = kit(bomb, ["a", "b", "c", "d", "e", "f"].slice(0, n), { random: seeded(n) });
    k.host("light");
    const e = k.state.experts[0];
    k.tap(e, "dial", 6);
    k.tap(e, "cut", 0);
    assert.equal(k.state.mistakes + k.state.solved.length, 0);
    assert.equal(k.phone(e).wires, undefined);
    assert.equal(k.phone(k.state.defuser).pages, undefined);
    assert.equal(k.phone(k.state.defuser).lamp, undefined);
    assert.deepEqual([...new Set(k.state.experts.flatMap((x) => pagesOf(k.state, x)))].sort(), ["lamp", "pictures", "wires"]);
    if (n > 2) {
      k.leave(e);
      assert.equal(new Set(k.state.experts.flatMap((x) => pagesOf(k.state, x))).size, 3);
      k.leave(k.state.defuser);
    } else k.leave(e);
    assert.equal(k.state.why, "left");
  }
});
