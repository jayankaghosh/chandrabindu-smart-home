import test from "node:test";
import assert from "node:assert/strict";
import liar from "../lib/games/liar.ts";
import { PAIRS, wordsAbout } from "../lib/games/liarWords.ts";

function game(n = 4, { level = "easy", random = () => 0.37 } = {}) {
  let used = [];
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const ctx = {
    players: ids, name: (id) => id.toUpperCase(), clock: null, finished: false, blinks: 0,
    after(ms, type) { this.clock = type; }, stop() { this.clock = null; }, finish() { this.finished = true; this.clock = null; },
    used: () => used, use: (l) => { used = l; }, random, shuffle: (l) => [...l], blink() { this.blinks++; },
  };
  const s = liar.start(ctx, undefined, { level });
  const P = (id, type, data) => liar.act(s, { by: "player", id, type, data }, ctx);
  const clock = () => liar.act(s, { by: "clock", type: ctx.clock }, ctx);
  const honest = () => ids.filter((i) => i !== s.liar);
  const toVote = () => { ids.forEach((i) => P(i, "seen")); while (s.step === "clue") P(s.order[s.turn % s.order.length], "done"); liar.act(s, { by: "host", type: "vote" }, ctx); };
  return { s, ctx, ids, P, clock, honest, toVote };
}

test("one spy with a word of their own, and nobody can tell from their phone who has it", () => {
  for (const level of ["easy", "hard"]) {
    const { s, ctx, ids } = game(4, { level }), phones = ids.map((i) => liar.phone(s, i, ctx));
    assert.ok(s.twin && s.twin !== s.word);
    assert.deepEqual(phones.filter((p) => p.word === s.twin).length, 1);
    assert.equal(phones.filter((p) => p.word === s.word).length, 3);
    assert.equal(new Set(phones.map((p) => JSON.stringify({ ...p, word: null, others: null, speaking: null }))).size, 1);
  }
});

test("until the end the TV and the other phones never carry the word or the liar", () => {
  const { s, ctx, honest, P, toVote } = game();
  const leak = () => {
    const tv = JSON.stringify(liar.tv(s, ctx));
    assert.ok(!tv.includes(s.word), `${s.step}: the word is on the TV`);
    assert.ok(!tv.includes(s.twin) && !/"liar"|"twin"/.test(tv), `${s.step}: the spy is on the TV`);
    for (const i of [honest()[0], s.liar]) assert.ok(!/"liar"|"twin"/.test(JSON.stringify(liar.phone(s, i, ctx))));
    assert.ok(!JSON.stringify(liar.phone(s, s.liar, ctx)).includes(`"word":"${s.word}"`));
  };
  leak();
  toVote();
  leak();
  P(honest()[0], "vote", s.liar);
  leak();
});

test("clues go round twice, then everyone argues, then votes", () => {
  const { s, ctx, ids, P, clock } = game(3);
  P(ids[0], "seen");
  assert.equal(s.step, "peek");
  clock();
  assert.equal(s.step, "clue");
  P(ids[1], "done");
  assert.equal(s.turn, 0, "only the one speaking can say they are done");
  for (let i = 0; i < 6; i++) clock();
  assert.equal(s.step, "argue");
  clock();
  assert.equal(s.step, "vote");
  assert.equal(ctx.clock, "vote");
});

test("the liar is caught, guesses wrong: each who saw it gets 2", () => {
  const { s, ctx, honest, P, toVote } = game();
  toVote();
  const [a, b, c] = honest();
  P(a, "vote", a);
  assert.equal(s.votes[a], undefined, "nobody votes for themselves");
  P(a, "vote", s.liar); P(b, "vote", s.liar); P(c, "vote", a); P(s.liar, "vote", a);
  // Two each: a tie means nobody was sure enough.
  assert.equal(s.step, "end");
  assert.equal(s.how, "away");

  const g = game();
  g.toVote();
  g.honest().forEach((i) => g.P(i, "vote", g.s.liar));
  g.P(g.s.liar, "vote", g.honest()[0]);
  assert.equal(g.s.step, "guess");
  const { choices } = liar.phone(g.s, g.s.liar, g.ctx);
  assert.ok(choices.includes(g.s.word) && !choices.includes(g.s.twin));
  g.P(g.honest()[0], "guess", g.s.word);
  assert.equal(g.s.step, "guess", "only the liar guesses");
  g.P(g.s.liar, "guess", choices.find((w) => w !== g.s.word));
  assert.equal(g.s.how, "caught");
  assert.deepEqual(g.honest().map((i) => g.s.scores[i]), [2, 2, 2]);
  assert.equal(g.s.scores[g.s.liar] ?? 0, 0);
  assert.ok(g.ctx.finished);
  assert.equal(liar.tv(g.s, g.ctx).word, g.s.word);
  assert.equal(liar.tv(g.s, g.ctx).twin, g.s.twin);
});

test("a caught liar who names the word wins after all", () => {
  const { s, honest, P, toVote } = game();
  toVote();
  honest().forEach((i) => P(i, "vote", s.liar));
  P(s.liar, "vote", honest()[0]);
  P(s.liar, "guess", s.word);
  assert.equal(s.how, "guessed");
  assert.equal(s.scores[s.liar], 3);
  assert.equal(s.scores[honest()[0]] ?? 0, 0);
});

test("playing again keeps the scores and never repeats a word until all are used", () => {
  const { ctx, s } = game();
  s.scores.p1 = 5;
  const all = PAIRS.easy.length;
  let now = s;
  const pair = (g) => [g.word, g.twin].sort().join(), used = new Set([pair(s)]);
  for (let i = 1; i < all; i++) { now = liar.start(ctx, now); used.add(pair(now)); }
  assert.equal(used.size, all);
  assert.equal(now.scores.p1, 5);
  assert.ok(liar.start(ctx, now).word);
});

test("leaving: the liar running away ends it, a speaker leaving passes the turn", () => {
  const g = game(5);
  g.ids.forEach((i) => g.P(i, "seen"));
  const go = (id) => { g.ctx.players = g.ctx.players.filter((x) => x !== id); liar.act(g.s, { by: "gone", id }, g.ctx); };
  const speaker = g.s.order.find((i) => i !== g.s.liar);
  g.s.turn = g.s.order.indexOf(speaker);
  go(speaker);
  assert.equal(g.s.step, "clue");
  assert.ok(g.ctx.players.includes(liar.tv(g.s, g.ctx).speaker));
  go(g.s.liar);
  assert.equal(g.s.how, "ran");
  assert.ok(g.ctx.finished);
});

test("votes still come to an end when someone leaves without voting", () => {
  const g = game(5);
  g.toVote();
  const [a, b, c, d] = g.honest();
  for (const i of [a, b, c]) g.P(i, "vote", g.s.liar);
  g.P(g.s.liar, "vote", a);
  g.ctx.players = g.ctx.players.filter((x) => x !== d);
  liar.act(g.s, { by: "gone", id: d }, g.ctx);
  assert.equal(g.s.step, "guess");
});

test("every kind of word has enough to choose from, and no pair is there twice", () => {
  const all = [...PAIRS.easy, ...PAIRS.hard];
  for (const t of all) { assert.equal(t.length, 3, t.join()); assert.notEqual(t[1], t[2]); assert.ok(wordsAbout(t[0]).length >= 8, t[0]); }
  assert.equal(new Set(all.map((t) => t.slice(1).sort().join())).size, all.length);
});
