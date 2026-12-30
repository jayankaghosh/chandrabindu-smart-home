import test from "node:test";
import assert from "node:assert/strict";
import bomb, { pagesOf } from "../lib/games/bomb.ts";
import { fits, order, PAGES, rightColour, rightDial, rightDigit, rightWire, rightWord, sayRule, steps, toward, WAYS, write } from "../lib/games/bombManual.ts";
import { kit, seeded } from "./gameKit.mjs";

const dice = (n) => kit(bomb, ["a", "b"], { random: seeded(n) }).ctx;

test("the wires follow the words of the manual", () => {
  const is = (when, wires, serial, yes) => assert.equal(fits(when, wires.split(" "), serial), yes, `${JSON.stringify(when)} ${wires}`);
  is({ is: "none", c: "red" }, "blue white black", "KOL 7", true);
  is({ is: "two", c: "red" }, "red blue red", "KOL 7", true);
  is({ is: "two", c: "red" }, "red red red", "KOL 7", false);
  is({ is: "many", c: "red" }, "red red red", "KOL 7", true);
  is({ is: "first", c: "red" }, "red blue white", "KOL 7", true);
  is({ is: "last", c: "red" }, "red blue white", "KOL 7", false);
  is({ is: "odd" }, "red blue white", "KOL 7", true);
  is({ is: "even" }, "red blue white", "KOL 0", true);
  is({ is: "twins" }, "red blue blue", "KOL 7", true);
  is({ is: "twins" }, "blue red blue", "KOL 7", false);
  const m = { 4: [{ when: { is: "two", c: "red" }, cut: { of: "last", c: "red" } }, { when: { is: "odd" }, cut: 1 }, { when: null, cut: -1 }] };
  assert.equal(rightWire(m, ["red", "red", "blue", "white"], "A 1"), 1);
  assert.equal(rightWire(m, ["red", "blue", "blue", "white"], "A 1"), 1);
  assert.equal(rightWire(m, ["red", "blue", "blue", "white"], "A 2"), 3);
  assert.deepEqual(sayRule(m[4][0]), ["Exactly two red?", "Cut the last red."]);
});

test("every manual has one answer to its bomb, and no two are alike", () => {
  const seen = new Set(), lines = {};
  for (let i = 0; i < 400; i++) for (const level of ["easy", "hard"]) {
    const serial = `ABC ${i % 10}`, d = dice(i * 7 + 1), { manual: m, parts: p } = write(d, [...PAGES], level, i % 5, serial);
    seen.add(JSON.stringify(m));
    const cut = rightWire(m.wires, p.wires, serial);
    assert.ok(cut >= 0 && cut < p.wires.length);
    if (level === "hard") { const n = m.wires[p.wires.length].findIndex((r) => fits(r.when, p.wires, serial)); lines[n] = (lines[n] ?? 0) + 1; }
    assert.equal(p.pictures.length, 4);
    assert.equal(m.pictures.filter((c) => p.pictures.every((x) => c.includes(x))).length, 1);
    assert.equal(order(m.pictures, p.pictures).length, 4);
    const dial = rightDial(m.lamp, p.lamp);
    assert.ok(dial >= 1 && dial <= 6);
    const far = steps(m.maze, p.maze.at);
    assert.ok(far.every((n) => n >= 0), "every square can be reached");
    assert.ok(far[p.maze.goal] >= 3);
    assert.ok(rightDigit(m.button, p.button) >= 0);
    assert.ok(p.words.buttons.includes(rightWord(m.words, p.words)));
    for (const k of [0, 1, 2]) assert.equal(new Set(Object.values(m.colours[k])).size, 4);
  }
  // The test's dice repeat now and then.
  assert.ok(seen.size > 780);
  for (const n of [0, 1, 2, 3]) assert.ok(lines[n] > 40, `line ${n} of the wires is hardly ever the one: ${lines[n]}`);
});

test("a dial's words do what the manual says", () => {
  const m = { dial: { red: [2, 5] }, twist: { HOLD: "add", HOT: "less", WAIT: "other" } }, is = (label, blinks, n) => assert.equal(rightDial(m, { lamp: "red", blinks, label }), n);
  is("PULL", false, 2); is("HOLD", true, 6); is("HOT", false, 1); is("WAIT", false, 5);
});

/** The taps that solve a page. */
function solve(k, page) {
  const s = k.state, d = s.defuser, { manual: m, parts: p } = s;
  if (page === "wires") k.tap(d, page, rightWire(m.wires, p.wires, s.serial));
  if (page === "pictures") for (const x of order(m.pictures, p.pictures)) k.tap(d, page, x);
  if (page === "lamp") k.tap(d, page, rightDial(m.lamp, p.lamp));
  if (page === "words") k.tap(d, page, rightWord(m.words, p.words));
  if (page === "colours") for (let i = 0; i < p.colours.length; i++) k.tap(d, page, rightColour(m.colours, p.colours, i, s.mistakes));
  if (page === "button") {
    while (Math.ceil((s.seconds * 1000 - (k.ctx.now() - s.began)) / 1000) % 10 !== rightDigit(m.button, p.button)) k.wait(1000);
    k.tap(d, page);
  }
  if (page === "maze") while (!s.solved.includes(page)) {
    const far = steps(m.maze, p.maze.goal);
    k.tap(d, page, Object.keys(WAYS).find((w) => m.maze.open[s.at] & WAYS[w] && far[toward(m.maze.size, s.at, w)] < far[s.at]));
  }
}

test("every bomb can be solved, the next is harder, has other puzzles, and someone else at the cutters", () => {
  for (const level of ["easy", "hard"]) {
    let last;
    const had = new Set();
    for (let i = 0; i < 150; i++) {
      const k = kit(bomb, ["a", "b", "c"], { last, how: last ? undefined : { level }, random: seeded(i + 1) });
      assert.equal(k.state.level, level);
      if (last) {
        assert.notEqual(k.state.defuser, last.defuser);
        const again = k.state.pages.filter((p) => last.pages.includes(p)).length;
        assert.ok(again <= k.state.pages.length + last.pages.length - (level === "easy" ? 5 : 7) || again === 0, "more of the same than there has to be");
      }
      k.tap(k.state.defuser, "light");
      for (const p of k.state.pages) { had.add(p); solve(k, p); }
      assert.equal(k.state.step, "safe", k.state.pages.join());
      assert.equal(k.state.mistakes, 0);
      assert.ok(k.done);
      last = k.state;
    }
    assert.equal(last.stage, 4);
    assert.equal(last.pages.length, level === "easy" ? 4 : 5);
    assert.equal(last.beaten, 150);
    assert.equal(had.size, level === "easy" ? 5 : 7);
  }
});

/** A game with this page on its bomb. */
const withPage = (page) => {
  for (let i = 1; ; i++) { const k = kit(bomb, ["a", "b"], { random: seeded(i) }); if (k.state.pages.includes(page)) { k.ring(); return k; } }
};

test("three mistakes or no time left, and it goes off", () => {
  const k = withPage("lamp"), d = k.state.defuser, wrong = [1, 2, 3, 4, 5, 6].filter((n) => n !== rightDial(k.state.manual.lamp, k.state.parts.lamp));
  for (const n of wrong.slice(0, 2)) k.tap(d, "lamp", n);
  assert.equal(k.state.step, "live");
  k.tap(d, "lamp", wrong[2]);
  assert.equal(k.state.step, "boom");
  const j = kit(bomb, ["a", "b"], { last: k.state });
  assert.equal(j.state.stage, 0);
  j.ring();
  j.ring();
  assert.equal(j.state.why, "time");
});

test("a wall costs a mistake and the edge doesn't", () => {
  const k = withPage("maze"), s = k.state, m = s.manual.maze;
  const wall = Object.keys(WAYS).find((w) => toward(m.size, s.at, w) !== null && !(m.open[s.at] & WAYS[w])), edge = Object.keys(WAYS).find((w) => toward(m.size, s.at, w) === null);
  if (edge) { k.tap(s.defuser, "maze", edge); assert.equal(s.mistakes, 0); }
  k.tap(s.defuser, "maze", "sideways");
  assert.equal(s.mistakes, 0);
  if (wall) { const at = s.at; k.tap(s.defuser, "maze", wall); assert.equal(s.mistakes, 1); assert.equal(s.at, at); }
});

test("a mistake changes what the colours stand for, and they start again", () => {
  const k = withPage("colours"), s = k.state, d = s.defuser;
  k.tap(d, "colours", rightColour(s.manual.colours, s.parts.colours, 0, 0));
  assert.equal(s.lit, 1);
  k.tap(d, "colours", ["red", "blue", "yellow", "green"].find((c) => c !== rightColour(s.manual.colours, s.parts.colours, 1, 0)));
  assert.equal(s.mistakes, 1);
  assert.equal(s.lit, 0);
  solve(k, "colours");
  assert.ok(s.solved.includes("colours"));
});

test("the button takes a tap just before or after its second, and no other", () => {
  const at = (ms) => {
    const k = withPage("button"), s = k.state, digit = rightDigit(s.manual.button, s.parts.button);
    // The clock shows the digit from this moment, for a second.
    let shown = s.seconds - 10; while (shown % 10 !== digit) shown--;
    k.wait((s.seconds - shown) * 1000 + ms);
    k.tap(s.defuser, "button");
    return s.solved.includes("button");
  };
  assert.deepEqual([-1500, -400, 500, 1400, 2500].map(at), [false, true, true, true, false]);
});

test("only the defuser can touch it, the phones say no more than they should, and every page is held by someone", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const k = kit(bomb, ["a", "b", "c", "d", "e", "f"].slice(0, n), { random: seeded(n) });
    k.host("light");
    const e = k.state.experts[0], d = k.phone(k.state.defuser), all = [...k.state.pages].sort();
    for (const p of k.state.pages) k.tap(e, p, 1);
    assert.equal(k.state.mistakes + k.state.solved.length, 0);
    for (const secret of ["wires", "pictures", "words", "parts", "serial"]) assert.equal(k.phone(e)[secret], undefined);
    assert.deepEqual(Object.keys(k.phone(e).manual), pagesOf(k.state, e));
    for (const secret of ["manual", "parts", "lamp", "button", "serial"]) assert.equal(d[secret], undefined);
    assert.equal(k.tv().manual, undefined);
    assert.deepEqual([...new Set(k.state.experts.flatMap((x) => pagesOf(k.state, x)))].sort(), all);
    if (n > 2) {
      k.leave(e);
      assert.equal(new Set(k.state.experts.flatMap((x) => pagesOf(k.state, x))).size, all.length);
      k.leave(k.state.defuser);
    } else k.leave(e);
    assert.equal(k.state.why, "left");
  }
});
