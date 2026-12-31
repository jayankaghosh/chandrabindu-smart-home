import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { kit, seeded } from "./gameKit.mjs";
import missing, { deal } from "../lib/games/missing.ts";
import { TOYS } from "../lib/games/missingToys.ts";
import antakshari from "../lib/games/antakshari.ts";
import { ENDS, LETTERS, THEMES, WORDS } from "../lib/games/antaCards.ts";

const unique = (l) => new Set(l).size === l.length;
const names = (tray) => tray.map((x) => x.toy);

test("What's missing: every toy is there once and has its picture", () => {
  assert.ok(TOYS.length >= 44 && unique(TOYS.map((t) => t.id)) && unique(TOYS.map((t) => t.name)));
  for (const t of TOYS) assert.ok(existsSync(new URL(`../public/games/missing/${t.id}.webp`, import.meta.url)), t.id);
});

test("What's missing: each trick is what it says, and only its answer is right", () => {
  const seen = new Set();
  for (const level of ["easy", "hard"]) for (let seed = 1; seed < 25; seed++) {
    const k = kit(missing, ["a", "b"], { random: seeded(seed), how: { level } });
    while (!k.done) {
      const s = k.state;
      if (s.step === "ask") {
        const b = names(s.before), a = names(s.after), by = (x, y) => x.filter((t) => !y.includes(t));
        seen.add(s.trick);
        assert.ok(unique(b) && unique(a) && unique(s.options) && s.options.length >= 4);
        assert.ok(s.answer.every((x) => s.options.includes(x)));
        if (s.trick === "gone" || s.trick === "two") { assert.deepEqual(by(b, a).sort(), [...s.answer].sort()); assert.equal(by(a, b).length, 0); assert.ok(!s.options.some((o) => a.includes(o))); }
        if (s.trick === "new") { assert.deepEqual(by(a, b), s.answer); assert.equal(by(b, a).length, 0); }
        if (s.trick === "swap") { assert.deepEqual(by(b, a), s.answer); assert.equal(by(a, b).length, 1); assert.ok(!s.options.includes(by(a, b)[0])); }
        if (s.trick === "colour") { assert.deepEqual(s.after.filter((x) => x.hue).map((x) => x.toy), s.answer); assert.ok(!TOYS.find((t) => t.id === s.answer[0]).mono); assert.deepEqual([...a].sort(), [...b].sort()); }
        if (s.trick === "move") assert.deepEqual(b.filter((t, i) => a[i] !== t).sort(), [...s.answer].sort());
      }
      k.ring();
    }
  }
  assert.deepEqual([...seen].sort(), ["colour", "gone", "move", "new", "swap", "two"]);
});

test("What's missing: neither the kind of change nor the answer is sent early", () => {
  const k = kit(missing, ["a", "b"], { random: seeded(7), how: { level: "hard" } });
  while (!k.done) {
    const tv = k.tv(), phone = k.phone("b");
    if (tv.step === "look" || tv.step === "cover") { assert.equal(tv.trick, null); assert.equal(phone.trick, null); assert.equal(phone.options, null); }
    if (tv.step === "ask") {
      assert.equal(tv.answer, null); assert.equal(phone.answer, null);
      k.tap("a", "pick", k.state.answer);
      assert.deepEqual(k.tv().table.map((r) => r.n), tv.table.map((r) => r.n), "the scores wait for the answer");
      assert.ok(!("got" in k.phone("a")) || k.phone("a").got === null);
    }
    k.ring();
  }
});

test("What's missing: quick is worth more, a pick is final, and the last round counts double", () => {
  const k = kit(missing, ["a", "b", "c"], { random: seeded(3), how: { level: "easy" } });
  const to = (step) => { while (k.tv().step !== step) k.ring(); };
  to("ask");
  const { answer, options } = k.state, wrong = options.find((o) => !answer.includes(o));
  k.tap("a", "pick", answer);
  k.tap("c", "pick", ["nonsense"]); k.tap("c", "pick", answer[0]);
  assert.deepEqual(k.tv().done, ["a"]);
  k.tap("c", "pick", [wrong]); k.tap("c", "pick", answer);
  k.wait(19_000);
  k.tap("b", "pick", answer);
  assert.equal(k.tv().step, "shown", "nobody is left to wait for");
  assert.deepEqual(["a", "b", "c"].map((id) => k.phone(id).got), [10, 6, 0]);
  while (!(k.tv().step === "ask" && k.tv().double)) k.ring();
  k.tap("a", "pick", k.state.answer); k.leave("b"); k.leave("c");
  assert.equal(k.phone("a").got, 20);
});

test("What's missing: a pause doesn't cost points, and tricks take turns", () => {
  const k = kit(missing, ["a"], { random: seeded(5) });
  while (k.tv().step !== "ask") k.ring();
  k.back(60_000); k.tap("a", "pick", k.state.answer);
  assert.equal(k.phone("a").got, 10);
  for (let i = 1; i < 30; i++) { const d = deal(kit(missing, ["a"], { random: seeded(i) }).ctx, ["gone", "new", "swap", "colour"], 8); assert.ok(d.every((t, j) => t !== d[j + 1])); assert.ok(d.every((t) => d.filter((x) => x === t).length === 2)); }
});

test("Antakshari: the cards are single words and themes, none twice", () => {
  for (const level of ["easy", "hard"]) {
    assert.ok(WORDS[level].length >= 30 && THEMES[level].length >= 24);
    for (const w of WORDS[level]) assert.ok(w.word && w.means && !w.word.includes(" "), w.word);
    for (const t of THEMES[level]) assert.ok(t.length <= 60, t);
    assert.ok(LETTERS[level].every((l) => ENDS.includes(l)));
  }
  assert.ok(unique([...WORDS.easy, ...WORDS.hard].map((w) => w.word)) && unique([...THEMES.easy, ...THEMES.hard]));
});

const start = (n = 4, o = {}) => { const k = kit(antakshari, [..."abcdefgh"].slice(0, n), { random: seeded(9), ...o }); k.team = (t) => k.tv().teams[t]; return k; };
const sing = (k) => { while (k.tv().step !== "sing") k.ring(); };

test("Antakshari: even teams, one tap changes sides, nobody is left alone against nobody", () => {
  const k = start(5);
  assert.deepEqual(k.tv().teams.map((t) => t.length).sort(), [2, 3]);
  const a = k.team(0)[0];
  k.tap(a, "switch"); assert.ok(k.team(1).includes(a));
  while (k.team(1).length > 1) k.tap(k.team(1)[0], "switch");
  k.tap(k.team(1)[0], "switch"); assert.equal(k.team(1).length, 1);
  k.leave(k.team(1)[0]); assert.equal(k.team(1).length, 1);
  k.come("z"); assert.ok(k.team(1).includes("z"));
});

test("Antakshari: the singers can't judge themselves, and the last letter is the next one's first", () => {
  const k = start(4); sing(k);
  const { up } = k.tv(), us = k.team(up), them = k.team(1 - up);
  k.tap(them[0], "sing"); assert.equal(k.tv().step, "sing");
  k.tap(us[0], "sing"); assert.equal(k.tv().step, "judge");
  k.tap(us[1], "vote", "yes"); assert.equal(k.tv().voted.length, 0);
  k.tap(them[0], "vote", "yes"); assert.equal(k.tv().step, "judge", "one of two is not most of them");
  k.tap(them[1], "vote", "yes"); assert.equal(k.tv().step, "letter");
  k.tap(us[0], "letter", "Z"); k.tap(them[0], "letter", "Q"); assert.equal(k.tv().step, "letter");
  k.tap(them[0], "letter", "V");
  assert.equal(k.tv().points[up], 1);
  k.ring();
  assert.deepEqual([k.tv().up, k.tv().card.text], [1 - up, "V"]);
  // No song: the letter goes to the others.
  k.ring(); assert.equal(k.tv().result.why, "none"); k.ring();
  assert.deepEqual([k.tv().up, k.tv().card.text], [up, "V"]);
});

test("Antakshari: judges who can't agree let it count, and one vote is enough after ten seconds", () => {
  const k = start(4); sing(k);
  const { up } = k.tv(), them = k.team(1 - up);
  k.tap(k.team(up)[0], "sing"); k.tap(them[0], "vote", "no"); k.tap(them[1], "vote", "yes"); assert.equal(k.tv().step, "letter");
  k.ring(); k.ring();
  const t = k.tv().up; k.tap(k.team(t)[0], "sing"); k.tap(k.team(1 - t)[0], "vote", "again");
  assert.equal(k.clock.ms, 10_000); k.ring();
  assert.deepEqual([k.tv().result.why, k.tv().result.points], ["again", 0]);
});

test("Antakshari: buzzing in the race without a song pays the other team", () => {
  const k = start(4);
  while (!(k.tv().kind === "race" && k.tv().step === "sing")) k.ring();
  assert.equal(k.tv().up, -1);
  const [us, them] = [k.team(1), k.team(0)], was = [...k.tv().points];
  k.tap(us[0], "sing"); k.tap(them[0], "sing"); assert.equal(k.tv().up, 1);
  k.tap(them[0], "vote", "no"); k.tap(them[1], "vote", "no");
  assert.deepEqual(k.tv().points, [was[0] + 2, was[1]]);
});

test("Antakshari: every game has all five rounds, the same number of songs for both, and the losers pay", () => {
  for (const n of [2, 3, 8]) for (const gone of [false, true]) {
    if (n - gone < 2) continue;
    const k = start(n, { how: { forfeit: "sip", level: "hard" } }), kinds = new Set(), turns = [0, 0], hummers = new Set();
    let i = 0, step = "";
    while (!k.done && i++ < 400) {
      const v = k.tv();
      if (gone && i === 6) { k.leave(k.players[0]); continue; }
      if (v.step !== step && v.step === "sing") { kinds.add(v.kind); if (v.up >= 0) turns[v.up]++; if (v.kind === "hum") { assert.ok(v.teams[v.up].includes(v.hum)); hummers.add(v.hum); } }
      step = v.step;
      k.players.forEach((p) => k.phone(p));
      if (v.step === "sing" && (v.up === 0 || v.up === -1)) k.tap(v.teams[0][0], "sing"); else k.ring();
    }
    assert.ok(k.done);
    assert.equal(kinds.size, 5); assert.equal(turns[0], turns[1]); assert.equal(hummers.size, 2);
    assert.deepEqual([...k.tv().pay.who].sort(), [...k.team(1)].sort());
  }
});

test("Antakshari: playing again keeps the teams, and the TV's button moves every step on", () => {
  const k = start(6); k.tap(k.team(0)[0], "switch");
  const teams = k.tv().teams;
  let i = 0; while (!k.done && i++ < 200) k.host("next");
  assert.ok(k.done);
  assert.deepEqual(start(6, { last: k.state }).tv().teams, teams);
});
