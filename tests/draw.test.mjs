import test from "node:test";
import assert from "node:assert/strict";
import draw from "../lib/games/draw.ts";
import { DRAW_WORDS, HARD_DRAW_WORDS } from "../lib/games/drawWords.ts";
import { judge } from "../lib/games/words.ts";
import { kit, seeded } from "./gameKit.mjs";

const table = (n = 3, level = "easy") => {
  const k = kit(draw, ["a", "b", "c", "d", "e"].slice(0, n), { random: seeded(n), how: { level } });
  const drawer = () => k.state.drawer, rest = () => k.players.filter((p) => p !== drawer());
  return { k, drawer, rest };
};

test("guesses forgive small slips, and say when they were close", () => {
  for (const g of ["an auto rickshaw", "autorickshaw", "Auto  Rickshaws!", "auto rikshaw", "RICKSHAW"]) assert.equal(judge(g, ["Auto rickshaw", "Rickshaw"]), "yes", g);
  assert.equal(judge("umbrlela", ["Umbrella"]), "yes");
  assert.equal(judge("cat", ["Bat"]), "no");
  assert.equal(judge("bats", ["Bat"]), "yes");
  assert.equal(judge("ches", ["Chess"]), "yes");
  assert.equal(judge("tomato", ["Tomatoes"]), "yes");
  assert.equal(judge("water", ["Watermelon"]), "close");
  // Two letters is half of a short word.
  assert.equal(judge("the moon", ["coins", "coin"]), "no");
  assert.equal(judge("river", ["tiger"]), "no");
  assert.equal(judge("a bus", ["Auto rickshaw"]), "no");
  assert.equal(judge("🙂", ["Bat"]), "no");
  assert.equal(new Set(DRAW_WORDS.map((w) => w[0])).size, DRAW_WORDS.length);
  assert.ok(DRAW_WORDS.length > 140);
});

test("only the drawer sees the words, and nobody's screen gives it away", () => {
  const { k, drawer, rest } = table();
  assert.equal(k.phone(drawer()).words.length, 3);
  assert.equal(k.phone(rest()[0]).words, null);
  const words = k.phone(drawer()).words;
  assert.ok(!words.some((w) => JSON.stringify(k.tv()).includes(w)));
  k.tap(rest()[0], "word", 2);
  assert.equal(k.state.step, "pick");
  k.tap(drawer(), "word", 2);
  assert.equal(k.phone(drawer()).word, words[2]);
  assert.equal(k.phone(rest()[0]).word, null);
  assert.ok(!JSON.stringify(k.tv()).includes(words[2]));
  assert.equal(k.tv().blanks.length, words[2].length);
  // A right guess and a near one stay off the TV as well.
  k.tap(rest()[0], "guess", words[2]);
  assert.ok(!JSON.stringify(k.tv()).toLowerCase().includes(words[2].toLowerCase()));
});

test("the fastest score most, the drawer scores for each, and all right ends it early", () => {
  const { k, drawer, rest } = table(4);
  k.tap(drawer(), "word", 0);
  const word = k.state.word[0], [x, y, z] = rest(), d = drawer();
  k.tap(x, "guess", "something else");
  k.tap(d, "guess", word);
  k.tap(y, "guess", word);
  k.tap(y, "guess", word);
  k.tap(x, "guess", word);
  assert.equal(k.state.step, "draw");
  k.tap(z, "guess", word);
  assert.equal(k.state.step, "shown");
  assert.deepEqual(k.state.gained, { [y]: 5, [x]: 4, [z]: 3, [d]: 6 });
  assert.equal(k.tv().word, word);
});

test("lines are taken only from the drawer, only when they are lines; undo takes back the whole last one", () => {
  const { k, drawer, rest } = table();
  k.tap(drawer(), "word", 0);
  const feed = () => draw.feed(k.state, null);
  k.tap(rest()[0], "draw", [[1, 0, 0, 5, 5]]);
  k.tap(drawer(), "draw", [[1, 0, 0, 5, 5, 9, 9], [1, 9, 0, 5, 5], [1, 0, 0, -5, 5], [1, 0, 0, 5], "x", [1, 0, 0, 5, 2000]]);
  assert.equal(feed().items.length, 1);
  const id = feed().id;
  k.tap(drawer(), "draw", [[2, 1, 1, 0, 0, 1, 1]]);
  k.tap(drawer(), "draw", [[2, 1, 1, 1, 1, 2, 2]]);
  assert.equal(feed().id, id);
  k.tap(drawer(), "undo");
  assert.notEqual(feed().id, id);
  assert.deepEqual(feed().items, [[1, 0, 0, 5, 5, 9, 9]]);
  k.tap(drawer(), "clear");
  assert.deepEqual(feed().items, []);
  assert.equal(draw.feed(k.state, rest()[0]), null);
});

test("everyone draws, a small table twice, and nobody at the phone doesn't stop it", () => {
  for (const [n, turns] of [[2, 4], [5, 5]]) {
    const { k } = table(n);
    const drew = [];
    while (!k.done) { if (k.state.step === "pick") drew.push(k.state.drawer); k.ring(); }
    assert.equal(drew.length, turns);
    assert.equal(new Set(drew).size, n);
    assert.equal(k.used.length, turns * 3);
  }
});

test("a drawer who leaves ends their turn; too few ends the game", () => {
  const { k, drawer } = table();
  k.tap(drawer(), "word", 0);
  const d = drawer();
  k.leave(d);
  assert.equal(k.tv().left, true);
  assert.equal(k.tv().word, null);
  assert.ok(!k.state.queue.includes(d));
  k.ring();
  assert.equal(k.state.step, "pick");
  k.leave(k.players[0]);
  assert.ok(k.done);
});

test("on Tricky there is one everyday word and two hard ones, worth two more to both", () => {
  const hard = new Set(HARD_DRAW_WORDS.map((w) => w[0])), score = (i) => {
    const { k, drawer, rest } = table(3, "hard");
    assert.deepEqual(k.phone(drawer()).words.map((w) => hard.has(w)), [false, true, true]);
    assert.deepEqual(k.phone(drawer()).extras, [0, 2, 2]);
    assert.equal(k.phone(rest()[0]).extras, null);
    k.tap(drawer(), "word", i);
    const guesser = rest()[0];
    k.tap(guesser, "guess", k.state.word[0]);
    return [k.state.scores[guesser], k.state.scores[drawer()]];
  };
  const easy = score(0);
  assert.deepEqual(score(1), easy.map((n) => n + 2));
});

test("the hard words are all different, and none is an everyday one too", () => {
  const all = [...DRAW_WORDS, ...HARD_DRAW_WORDS].map((w) => w[0].toLowerCase());
  assert.deepEqual(all.filter((w, i) => all.indexOf(w) !== i), []);
});
