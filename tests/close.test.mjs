import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import close, { verdict } from "../lib/games/close.ts";
import { CLOSE_PHOTOS } from "../lib/games/closePhotos.ts";
import { exactly } from "../lib/games/words.ts";
import { kit, seeded } from "./gameKit.mjs";

const table = (n = 3, look = true) => {
  const k = kit(close, ["a", "b", "c", "d"].slice(0, n), { random: seeded(8) });
  if (look) k.ring();
  return { k, answer: () => CLOSE_PHOTOS[k.state.photo].answers[0] };
};

test("the category comes first, on its own, and is not one of the hints", () => {
  const { k, answer } = table(2, false);
  const { cat, hints } = CLOSE_PHOTOS[k.state.photo];
  assert.equal(k.state.step, "cat");
  for (const v of [k.tv(), k.phone("a")]) assert.equal(v.cat, cat);
  k.tap("a", "guess", answer());
  k.tap("a", "skip");
  k.tap("b", "skip");
  assert.deepEqual([k.state.step, k.state.level, k.state.scores.a], ["cat", 0, 0]);
  k.ring();
  assert.equal(k.state.step, "look");
  assert.equal(k.tv().cat, cat);
  assert.deepEqual(k.tv().hints, []);
  k.tap("a", "skip");
  k.tap("b", "skip");
  assert.deepEqual(k.tv().hints, [hints[0]]);
  k.leave("a");
  k.ring(); k.ring(); k.ring(); k.ring();
  assert.equal(k.state.step, "cat");
});

test("it zooms out only when everyone who is still looking has given up, three hints at most", () => {
  const { k, answer } = table();
  k.tap("a", "skip");
  k.tap("b", "skip");
  k.tap("b", "guess", "a wild idea");
  k.tap("c", "skip");
  assert.equal(k.state.level, 0);
  k.tap("b", "skip");
  assert.equal(k.state.level, 1);
  assert.deepEqual(k.state.skipped, []);
  assert.equal(k.tv().hints.length, 1);
  k.tap("a", "guess", answer());
  assert.equal(k.state.scores.a, 4);
  k.tap("a", "guess", answer());
  k.tap("a", "skip");
  assert.equal(k.state.scores.a, 4);
  for (const level of [2, 3]) { k.tap("b", "skip"); k.tap("c", "skip"); assert.equal(k.state.level, level); }
  k.tap("b", "guess", answer());
  k.tap("c", "skip");
  assert.equal(k.state.step, "shown");
  assert.deepEqual(k.state.scores, { a: 4, b: 1, c: 0 });
});

test("neither the TV nor a phone knows the answer before it is shown", () => {
  const { k, answer } = table();
  const name = () => CLOSE_PHOTOS[k.state.photo].name;
  k.tap("a", "guess", answer());
  k.tap("b", "guess", `${answer().slice(0, -3)}zz`);
  for (const v of [k.tv(), k.phone("a"), k.phone("c")]) assert.ok(v.name === null && !JSON.stringify(v).toLowerCase().includes(answer().toLowerCase()));
  k.tap("b", "guess", answer());
  k.tap("c", "guess", answer());
  assert.equal(k.state.step, "shown");
  assert.equal(k.tv().name, name());
  assert.equal(k.tv().unused.n, 1);
});

test("the first to get it has one point more than whoever comes after with as many hints", () => {
  const { k, answer } = table();
  assert.equal(k.phone("a").bonus, 1);
  for (const id of ["b", "a", "c"]) { k.tap(id, "guess", answer()); if (id === "b") assert.equal(k.phone("a").bonus, 0); }
  assert.deepEqual(k.state.scores, { a: 4, b: 5, c: 4 });
  assert.deepEqual(k.tv().got.map((g) => g.points), [5, 4, 4]);
  assert.deepEqual([k.phone("b").got, k.phone("a").got], [5, 4]);
  k.ring();
  k.ring();
  k.tap("c", "guess", answer());
  assert.equal(k.state.scores.c, 9);
});

test("the ten pictures of a game are of ten different kinds", () => {
  for (let seed = 1, last, used; seed < 40; seed++) {
    const k = kit(close, ["a", "b"], { random: seeded(seed), last, used }), all = [k.state.photo, ...k.state.queue];
    assert.equal(new Set(all.map((i) => CLOSE_PHOTOS[i].cat)).size, 10);
    [last, used] = [k.state, k.used];
  }
});

test("ten pictures, none twice, and other ones the next time", () => {
  const seen = [];
  const { k } = table(2);
  while (!k.done) { if (k.state.step === "look" && !k.state.level) seen.push(k.state.photo); k.ring(); }
  assert.equal(new Set(seen).size, 10);
  const next = kit(close, ["a", "b"], { last: k.state, used: k.used });
  assert.ok(![next.state.photo, ...next.state.queue].some((p) => seen.includes(p)));
});

test("someone who leaves is not waited for", () => {
  const { k } = table();
  k.tap("a", "skip");
  k.tap("b", "skip");
  k.leave("c");
  assert.equal(k.state.level, 1);
});

test("the library: every picture is there with three hints that don't say it, and a wrong picture's name is never taken for a slip", () => {
  assert.ok(CLOSE_PHOTOS.length >= 200);
  const kinds = Map.groupBy(CLOSE_PHOTOS, (p) => p.cat);
  assert.ok(kinds.size >= 20);
  for (const [kind, l] of kinds) assert.ok(l.length >= 3 && l.length <= CLOSE_PHOTOS.length / 8, `${kind}: ${l.length}`);
  CLOSE_PHOTOS.forEach((p, i) => {
    for (const f of [`${i}`, ...[0, 1, 2, 3].map((l) => `${i}-${l}`)]) assert.ok(fs.existsSync(`public/games/close/p/${f}.webp`), f);
    assert.equal(p.hints.length, 3);
    assert.ok(p.cat, p.name);
    for (const a of p.answers) assert.ok(!new RegExp(`\\b${a}\\b`, "i").test(p.cat), `${p.name}: ${p.cat}`);
    for (const h of p.hints) for (const a of p.answers) assert.ok(!new RegExp(`\\b${a}\\b`, "i").test(h), `${p.name}: ${h}`);
    assert.equal(verdict(p.name, p), "yes", p.name);
    assert.ok(p.at.length === 3 && p.at[0] - p.at[2] >= -0.001 && p.at[0] + p.at[2] <= 1.001 && p.at[1] - p.at[2] >= -0.001 && p.at[1] + p.at[2] <= 1.001, p.name);
    for (const o of CLOSE_PHOTOS) if (o !== p) for (const a of p.answers) if (!exactly(a, o.answers)) assert.notEqual(verdict(a, o), "yes", `${a} is also ${o.name}`);
  });
});
