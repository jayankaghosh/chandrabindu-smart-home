import test from "node:test";
import assert from "node:assert/strict";
import photo from "../lib/games/photo.ts";
import { PROMPTS, TWISTS } from "../lib/games/photoPrompts.ts";
import { kit, seeded } from "./gameKit.mjs";

const table = (n = 3) => kit(photo, ["a", "b", "c", "d"].slice(0, n), { random: seeded(4) });
const snap = (k, id, name = `${id}${k.state.round}`, words = "") => k.tap(id, "snap", { photo: name, words });

test("nobody sees a photo before the wall goes up, and a new one replaces the old", () => {
  const k = table();
  snap(k, "a", "one", "  Still \n rings! ");
  assert.deepEqual(k.tv().sent, ["a"]);
  assert.ok(!JSON.stringify(k.tv()).includes("one"));
  assert.ok(!JSON.stringify(k.phone("b")).includes("one"));
  assert.equal(k.phone("a").mine.words, "Still rings!");
  snap(k, "a", "two");
  assert.deepEqual(k.dropped, ["one"]);
  snap(k, "b");
  snap(k, "c");
  assert.equal(k.state.step, "vote");
  assert.equal(k.tv().shots.length, 3);
  assert.deepEqual(k.phone("a").shots.map((x) => x.id).sort(), ["b", "c"]);
});

test("votes: not for yourself, one each, and the hearts are the points", () => {
  const k = table();
  for (const p of k.players) snap(k, p);
  k.tap("a", "vote", "a");
  k.tap("a", "vote", "nobody");
  assert.equal(k.tv().voted, 0);
  k.tap("a", "vote", "b");
  k.tap("a", "vote", "c");
  k.tap("b", "vote", "c");
  k.tap("c", "vote", "b");
  assert.equal(k.state.step, "result");
  assert.deepEqual(k.state.scores, { a: 0, b: 1, c: 2 });
  snap(k, "a", "late");
  assert.ok(k.dropped.includes("late"));
});

test("a whole game lets go of every photo but the best of each round", () => {
  const k = table();
  const all = [];
  while (!k.done) {
    if (k.state.step === "hunt") for (const p of k.players) { all.push(`${p}${k.state.round}`); snap(k, p); }
    else if (k.state.step === "vote") { k.tap("a", "vote", "b"); k.tap("b", "vote", "c"); k.tap("c", "vote", "b"); }
    else k.host("next");
  }
  assert.deepEqual(k.tv().best.map((x) => x.photo), ["b1", "b2", "b3", "b4", "b5"]);
  assert.deepEqual([...k.dropped].sort(), all.filter((x) => !x.startsWith("b")).sort());
  assert.equal(k.state.scores.b, 10);
});

test("nobody, or only one, found something", () => {
  const k = table();
  k.ring();
  assert.equal(k.state.step, "result");
  assert.equal(k.state.best.length, 0);
  k.ring();
  snap(k, "c");
  k.ring();
  assert.equal(k.state.step, "result");
  assert.equal(k.state.scores.c, 1);
});

test("someone who leaves takes their photo and the votes for it with them", () => {
  const k = table(4);
  for (const p of k.players) snap(k, p);
  k.tap("a", "vote", "d");
  k.tap("b", "vote", "c");
  k.leave("d");
  assert.ok(k.dropped.includes("d1"));
  assert.equal(k.phone("a").vote, null);
  k.tap("a", "vote", "c");
  k.tap("c", "vote", "a");
  assert.equal(k.state.step, "result");
  k.leave("a");
  k.leave("b");
  assert.ok(k.done);
});

test("no prompt twice", () => assert.equal(new Set(PROMPTS.map((p) => p[0])).size, PROMPTS.length));

test("on Tricky every round has its own catch, on the TV and on the phones; on Relaxed there is none", () => {
  const k = kit(photo, ["a", "b", "c"], { random: seeded(4), how: { level: "hard" } }), seen = [];
  while (!k.done) {
    if (k.state.step === "hunt") { seen.push(k.tv().twist); assert.equal(k.phone("a").twist, k.tv().twist); }
    k.ring();
  }
  assert.ok(seen.length > 2 && seen.every((t) => TWISTS.includes(t)));
  assert.equal(new Set(seen).size, seen.length);
  assert.equal(kit(photo, ["a", "b", "c"], { how: { level: "easy" } }).tv().twist, null);
  assert.equal(new Set(PROMPTS.map((p) => p[0])).size, PROMPTS.length);
  assert.ok(PROMPTS.every((p) => p.length === 2));
});
