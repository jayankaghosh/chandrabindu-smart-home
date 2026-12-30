import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import close from "../lib/games/close.ts";
import { CLOSE_PHOTOS } from "../lib/games/closePhotos.ts";
import { judge } from "../lib/games/words.ts";
import { kit, seeded } from "./gameKit.mjs";

const table = (n = 3) => {
  const k = kit(close, ["a", "b", "c", "d"].slice(0, n), { random: seeded(8) });
  return { k, answer: () => CLOSE_PHOTOS[k.state.photo].answers[0] };
};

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
  assert.equal(k.state.scores.a, 3);
  k.tap("a", "guess", answer());
  k.tap("a", "skip");
  assert.equal(k.state.scores.a, 3);
  for (const level of [2, 3]) { k.tap("b", "skip"); k.tap("c", "skip"); assert.equal(k.state.level, level); }
  k.tap("b", "guess", answer());
  k.tap("c", "skip");
  assert.equal(k.state.step, "shown");
  assert.deepEqual(k.state.scores, { a: 3, b: 1, c: 0 });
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

test("ten pictures, none twice, and other ones the next time", () => {
  const seen = [];
  const { k } = table(2);
  while (!k.done) { if (k.state.step === "look" && !k.state.level) seen.push(k.state.photo); k.ring(); }
  assert.equal(new Set(seen).size, 10);
  const next = kit(close, ["a", "b"], { last: k.state });
  assert.ok(![next.state.photo, ...next.state.queue].some((p) => seen.includes(p)));
});

test("someone who leaves is not waited for", () => {
  const { k } = table();
  k.tap("a", "skip");
  k.tap("b", "skip");
  k.leave("c");
  assert.equal(k.state.level, 1);
  k.leave("b");
  assert.ok(k.done);
});

test("the library: every picture is there with three hints that don't say it, and no answer fits two of them", () => {
  assert.ok(CLOSE_PHOTOS.length >= 40);
  CLOSE_PHOTOS.forEach((p, i) => {
    for (const f of [`${i}`, ...[0, 1, 2, 3].map((l) => `${i}-${l}`)]) assert.ok(fs.existsSync(`public/games/close/p/${f}.webp`), f);
    assert.equal(p.hints.length, 3);
    for (const h of p.hints) for (const a of p.answers) assert.ok(!new RegExp(`\\b${a}\\b`, "i").test(h), `${p.name}: ${h}`);
    assert.equal(judge(p.name, p.answers), "yes", p.name);
    assert.ok(p.at.length === 3 && p.at[0] - p.at[2] >= -0.001 && p.at[0] + p.at[2] <= 1.001 && p.at[1] - p.at[2] >= -0.001 && p.at[1] + p.at[2] <= 1.001, p.name);
    for (const o of CLOSE_PHOTOS) if (o !== p) for (const a of p.answers) assert.notEqual(judge(a, o.answers), "yes", `${a} is also ${o.name}`);
  });
});
