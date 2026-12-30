import test from "node:test";
import assert from "node:assert/strict";
import { kit, seeded } from "./gameKit.mjs";
import { GAMES } from "../lib/games/catalog.ts";
import { DECK as SAY } from "../lib/games/sayCards.ts";
import { DECK as MIME } from "../lib/games/mimeCards.ts";
import { LOST } from "../lib/games/lostCards.ts";
import { WHO } from "../lib/games/whoCards.ts";
import { FIBS } from "../lib/games/fibCards.ts";
import { DARES, TRUTHS } from "../lib/games/dareCards.ts";
import { CRIMES, QUESTIONS, WORDS } from "../lib/games/alibiCards.ts";
import { CLAIMS, FACTS } from "../lib/games/pleadCards.ts";
import { BLANKS } from "../lib/games/blankCards.ts";
import { ADVICE } from "../lib/games/adviceCards.ts";
import { HAND } from "../lib/games/deck.ts";

const load = async (id) => (await import(`../lib/games/${id}.ts`)).default;
const [say, mime, lost, alibi, plead, who, fib, dare, blank, advice] = await Promise.all(["say", "mime", "lost", "alibi", "plead", "who", "fib", "dare", "blank", "advice"].map(load));
const ALL = { say, mime, lost, alibi, plead, who, fib, dare, blank, advice };
const three = ["a", "b", "c"];
const unique = (l) => new Set(l).size === l.length;

test("the cards are whole, and none is there twice", () => {
  for (const deck of [SAY, MIME]) for (const level of ["easy", "hard"]) { assert.ok(deck[level].length >= 55); assert.ok(unique(deck[level].map((c) => c.word))); }
  for (const c of [...SAY.easy, ...SAY.hard]) { assert.equal(c.ban.length, 5, c.word); assert.ok(unique(c.ban), c.word); assert.ok(!c.ban.some((b) => b.toLowerCase() === c.word.toLowerCase()), c.word); }
  assert.ok(unique(LOST.map((l) => l.a)));
  for (const k of ["film", "saying", "show", "thing"]) assert.ok(LOST.filter((l) => l.kind === k).length >= 12, k);
  for (const l of LOST) { assert.ok(l.d.length > 20 && l.d.length < 170, l.a); assert.ok(!l.d.toLowerCase().includes(l.a.toLowerCase()), l.a); }
  assert.ok(unique(WHO.map((w) => w.name)) && WHO.every((w) => w.hint));
  assert.ok(unique(FIBS.map((f) => f.q)));
  for (const f of FIBS) { assert.equal(f.lies.length, 3, f.q); assert.ok(unique([f.a, ...f.lies]), f.q); assert.ok([f.a, ...f.lies].every((t) => t.length <= 60), f.q); }
  for (const heat of ["mild", "spicy", "wild"]) { assert.ok(TRUTHS[heat].length >= 20 && DARES[heat].length >= 20); assert.ok(unique([...TRUTHS[heat], ...DARES[heat]])); }
  for (const l of [CRIMES, QUESTIONS, WORDS, CLAIMS, FACTS]) assert.ok(l.length >= 24 && unique(l));
});

test("every party game gets to its end by the clock alone, whoever leaves on the way", () => {
  for (const [id, game] of Object.entries(ALL)) for (const n of [2, 3, 8]) for (const gone of [false, true]) {
    if (n - gone < (["fib", "blank", "advice"].includes(id) ? 3 : 2)) continue;
    const k = kit(game, [..."abcdefgh"].slice(0, n), { random: seeded(n + 5), how: { forfeit: "sip", level: "hard" } });
    let i = 0;
    while (!k.done && i++ < 900) {
      if (gone && i === 5) k.leave(k.tv().holder ?? k.tv().teller ?? k.tv().speaker ?? k.tv().asker ?? k.tv().who ?? "a");
      k.tv(); k.players.forEach((p) => k.phone(p));
      if (!k.done) k.ring();
    }
    assert.ok(k.done, `${id} with ${n}${gone ? ", one gone" : ""}`);
    assert.equal(k.tv().step, "end");
    assert.equal(k.tv().table.length, n - gone);
  }
});

test("the TV's button moves every step of every party game on", () => {
  for (const [id, game] of Object.entries(ALL)) {
    const k = kit(game, three, { random: seeded(4) });
    let i = 0;
    while (!k.done && i++ < 200) k.tv().step === "spin" ? k.ring() : k.host("next"); // the bottle has no button
    assert.ok(k.done, `${id} is stuck at ${k.tv().step}`);
  }
});

test("coming last costs what the table chose, and nobody pays when all are level", () => {
  const k = kit(lost, three, { how: { forfeit: "water" } });
  const right = () => LOST.find((l) => l.d === k.tv().text).a;
  while (!k.done) { if (k.tv().step === "pick") { k.tap("a", "pick", right()); k.tap("b", "pick", right()); k.tap("c", "pick", k.phone("c").choices.find((c) => c !== right())); } else k.ring(); }
  assert.deepEqual(k.tv().pay, { who: ["c"], text: "One big glass of water. You'll be glad tomorrow." });
  assert.deepEqual(k.tv().table.map((r) => [r.id, r.n]), [["a", 24], ["b", 16], ["c", 0]]);
  const flat = kit(lost, three, { how: { forfeit: "sip" } });
  while (!flat.done) flat.ring();
  assert.equal(flat.tv().pay, null);
  assert.equal(kit(lost, three, { how: { forfeit: "a lot of vodka" } }).state.forfeit, "none");
});

test("Don't say it: only the holder and the listener see the card, a double tap counts once, and a slip pays the listener", () => {
  const k = kit(say, three, { how: { level: "easy" } });
  const { holder, watcher } = k.tv(), third = three.find((p) => p !== holder && p !== watcher);
  assert.ok(watcher && watcher !== holder);
  k.tap(third, "go"); assert.equal(k.tv().step, "ready");
  k.tap(holder, "go");
  const word = k.phone(holder).card.word;
  assert.equal(k.phone(watcher).card.word, word);
  assert.ok(!JSON.stringify([k.tv(), k.phone(third)]).includes(word));
  k.tap(holder, "got", { n: 0, who: watcher }); assert.equal(k.tv().done.length, 0, "the listener can't guess");
  k.tap(holder, "got", { n: 0, who: third }); k.tap(holder, "got", { n: 0, who: third });
  assert.equal(k.tv().done.length, 1);
  k.tap(watcher, "slip", { n: 1 });
  assert.deepEqual([holder, watcher, third].map((p) => k.phone(p).score), [1, 1, 1]);
  for (let i = 2; i < 7; i++) k.tap(holder, "skip", { n: i });
  assert.equal(k.phone(holder).skips, 0); assert.equal(k.tv().done.length, 5);
  k.ring(); assert.equal(k.tv().step, "recap");
  assert.ok(k.used.length <= 6, "cards nobody saw are not used up");
});

test("Act it out with two: only the actor scores, and the word stays off the TV", () => {
  const k = kit(mime, ["a", "b"]), { holder } = k.tv(), other = holder === "a" ? "b" : "a";
  assert.equal(k.tv().watcher, null);
  k.tap(holder, "go");
  const word = k.phone(holder).card.word;
  assert.ok(!JSON.stringify([k.tv(), k.phone(other)]).includes(word));
  k.tap(holder, "slip", { n: 0 }); assert.equal(k.tv().done.length, 0);
  k.tap(holder, "got", { n: 0, who: other });
  assert.deepEqual([k.phone(holder).score, k.phone(other).score], [1, 0]);
});

test("Bad translator: the answer is not sent early, and a pick is final", () => {
  const k = kit(lost, three, { how: { level: "hard" } });
  assert.deepEqual(k.tv().choices, []);
  k.ring();
  const right = LOST.find((l) => l.d === k.tv().text), wrong = k.tv().choices.find((c) => c !== right.a);
  assert.equal(k.tv().choices.length, 6); assert.ok(k.tv().choices.includes(right.a)); assert.equal(k.tv().answer, null);
  k.tap("a", "pick", wrong); k.tap("a", "pick", right.a); k.tap("b", "pick", "nonsense");
  assert.equal(k.phone("a").mine, wrong); assert.deepEqual(k.tv().picked, ["a"]);
});

test("Alibi: buzzing near a word catches it, a word nobody caught pays, and the TV never says when one was used", () => {
  const k = kit(alibi, three, { how: { level: "easy" } }), t = k.tv().teller, [x, y] = three.filter((p) => p !== t);
  assert.equal(k.phone(x).words, null);
  k.tap(t, "go");
  const w = k.phone(t).words.map((q) => q.word), before = JSON.stringify(k.tv());
  k.tap(t, "said", w[0]);
  assert.equal(JSON.stringify(k.tv()), before);
  k.wait(3_000); k.tap(x, "buzz"); k.tap(x, "buzz");
  assert.equal(k.tv().buzzes[x], 1, "one press is one buzz");
  k.wait(12_000); k.tap(t, "said", w[1]); k.wait(9_000); k.tap(y, "buzz");
  k.ring(); assert.ok(k.tv().question); k.ring(); k.ring();
  assert.equal(k.tv().step, "show");
  assert.deepEqual(k.tv().words.map((q) => q.by), [[x], [], []]);
  assert.deepEqual([t, x, y].map((p) => k.phone(p).score), [2, 1, 0]);
});

test("Defend the impossible: the facts come one by one, votes are secret and the score is out of ten", () => {
  const k = kit(plead, three, { how: { level: "hard" } }), s = k.tv().speaker, [x, y] = three.filter((p) => p !== s);
  k.tap(s, "claim", "something else"); assert.equal(k.tv().step, "choose");
  k.tap(s, "claim", k.phone(s).two[1]);
  assert.equal(k.tv().facts.length, 0); k.ring(); assert.equal(k.tv().facts.length, 1); k.ring(); k.ring(); assert.equal(k.tv().facts.length, 3); k.ring();
  assert.equal(k.tv().step, "vote");
  k.tap(s, "vote", 5); k.tap(x, "vote", 9); k.tap(x, "vote", 5);
  assert.deepEqual(k.tv().votes, []);
  k.tap(y, "vote", 2);
  assert.equal(k.tv().got, 7); assert.equal(k.phone(s).score, 7);
});

test("Who am I?: your own name never reaches your phone or the TV, and a no passes the turn", () => {
  const k = kit(who, three, { how: { level: "easy" } }), a = k.tv().asker, mine = k.state.who[a].name, [x] = three.filter((p) => p !== a);
  assert.ok(!JSON.stringify([k.tv(), k.phone(a)]).includes(mine));
  assert.equal(k.phone(x).others.find((o) => o.id === a).name, mine);
  k.tap(a, "answer", { q: 0, a: "yes" }); assert.equal(k.tv().said, null, "you can't answer yourself");
  k.tap(x, "answer", { q: 0, a: "yes" }); assert.equal(k.tv().asker, a);
  k.tap(x, "answer", { q: 0, a: "no" }); assert.equal(k.tv().asker, a, "two people tapping for the same question count once");
  k.tap(x, "answer", { q: 1, a: "no" }); const b = k.tv().asker; assert.notEqual(b, a);
  const y = three.find((p) => p !== b);
  k.tap(y, "found", { q: 2 }); assert.equal(k.tv().names[b], k.state.who[b].name); k.ring();
  const c = k.tv().asker; k.tap(b, "found", { q: 3 }); k.ring();
  assert.ok(k.done);
  assert.deepEqual([k.phone(b).score, k.phone(c).score], [3, 2]);
});

test("Fake it: the truth can't be handed in as a lie, the same lie is one answer, and each fooled friend pays", () => {
  const k = kit(fib, three), f = FIBS.find((q) => q.q === k.tv().q);
  assert.equal(k.phone("a").ready.length, 2); assert.ok(!k.phone("a").ready.includes(f.a));
  k.tap("a", "lie", f.a.toUpperCase()); assert.equal(k.phone("a").hit, true); assert.deepEqual(k.tv().wrote, []);
  k.tap("a", "lie", "  my   own <b>idea "); k.tap("b", "lie", "My own <b>idea"); k.tap("c", "lie", f.lies[0]);
  assert.equal(k.tv().step, "vote"); assert.equal(k.tv().options.length, 4);
  assert.ok(!JSON.stringify([k.tv(), k.phone("a")]).includes('"true"'));
  const at = (t) => k.tv().options.findIndex((o) => o.text.toLowerCase() === t.toLowerCase());
  k.tap("a", "vote", at("my own <b>idea")); assert.equal(k.phone("a").vote, null, "not your own");
  k.tap("a", "vote", at(f.a)); k.tap("b", "vote", at(f.lies[0])); k.tap("c", "vote", at("my own <b>idea"));
  assert.equal(k.tv().step, "show");
  assert.deepEqual(three.map((p) => k.phone(p).score), [3, 1, 1]);
});

test("Truth or dare: everyone gets their share, one swap, and names in the text are somebody else's", () => {
  const k = kit(dare, three, { how: { heat: "mild" }, random: seeded(3) }), had = {};
  while (!k.done) {
    const v = k.tv();
    if (v.step === "spin") { assert.equal(k.phone(v.who).mine, false, "the phone doesn't tell before the bottle does"); had[v.who] = (had[v.who] ?? 0) + 1; k.ring(); }
    else if (v.step === "choose") k.tap(v.who, "dare");
    else if (v.step === "do") {
      assert.ok(!v.text.includes("{x}"));
      const first = v.text; k.tap(v.who, "swap"); const second = k.tv().text; assert.notEqual(second, first);
      k.tap(v.who, "swap"); assert.equal(k.tv().text, second);
      k.tap(v.who, "vote", true); assert.deepEqual(k.tv().voted, []);
      three.filter((p) => p !== v.who).forEach((p) => k.tap(p, "vote", true));
      assert.equal(k.tv().did, true);
    } else k.ring();
  }
  assert.ok(Math.max(...Object.values(had)) - Math.min(...Object.values(had)) <= 1, JSON.stringify(had));
  assert.ok(k.tv().table.every((r) => r.n === had[r.id] * 2));
});

test("every game's name and line fit above the boxes on the choosing page", () => {
  for (const g of GAMES) { assert.ok(g.name.length <= 28, g.name); assert.ok(g.line.length <= 80, g.line); }
});

test("Fill in the blank and Worst advice have plenty of cards, each fits its place, and none is there twice", () => {
  assert.deepEqual(Object.keys(BLANKS), ["mild", "spicy", "wild"]);
  for (const [k, d] of [...Object.entries(BLANKS), ["advice", ADVICE]]) {
    assert.ok(d.prompts.length >= 80 && d.cards.length >= 170, k);
    assert.ok(unique(d.prompts) && unique(d.cards), k);
    for (const c of d.cards) assert.ok(c.length <= (k === "advice" ? 70 : 60) && !c.includes("____"), c);
    for (const p of d.prompts) assert.ok(p.length <= 90 && (k === "advice" || p.split("____").length === 2), p);
  }
  assert.ok(unique(Object.values(BLANKS).flatMap((d) => d.cards)), "a card belongs to one deck only");
});

test("Fill in the blank: only cards of the chosen deck, a hand is its owner's secret, and the judge alone decides", () => {
  for (const heat of ["mild", "spicy", "wild"]) {
    const k = kit(blank, three, { how: { heat, adult: heat === "wild" }, random: seeded(2) });
    for (let i = 0; !k.done && i < 40; i++) { if (k.tv().step === "play") { assert.ok(BLANKS[heat].prompts.includes(k.tv().prompt)); for (const p of three) assert.ok(k.phone(p).hand.every((c) => BLANKS[heat].cards.includes(c))); } k.ring(); }
    assert.ok(k.done);
  }
  assert.equal(kit(blank, three, {}).tv().heat, "mild", "the one for everybody, unless asked otherwise");
  assert.equal(kit(blank, three, { how: { heat: "constructor" } }).tv().heat, "mild");
  const k = kit(blank, ["a", "b", "c", "d"], { how: { adult: true }, random: seeded(5) }), judge = k.tv().judge, [x, y, z] = k.players.filter((p) => p !== judge);
  const hands = k.players.map((p) => k.phone(p).hand);
  assert.ok(hands.every((h) => h.length === HAND) && unique(hands.flat()));
  assert.ok(!hands.flat().some((c) => JSON.stringify(k.tv()).includes(c)));
  k.tap(judge, "play", k.phone(judge).hand[0]);
  k.tap(x, "play", k.phone(y).hand[0]);
  assert.deepEqual(k.tv().played, [], "not the judge, and not somebody else's card");
  const card = k.phone(x).hand[0];
  k.tap(x, "play", card); k.tap(x, "play", k.phone(x).hand[0]);
  assert.equal(k.phone(x).played, card);
  k.tap(y, "swap"); const second = k.phone(y).hand; k.tap(y, "swap");
  assert.deepEqual(k.phone(y).hand, second, "one new hand in a game");
  k.tap(y, "play", second[0]); k.tap(z, "play", k.phone(z).hand[0]);
  assert.equal(k.tv().step, "vote");
  assert.ok(k.tv().options.length === 3 && !JSON.stringify(k.tv().options).includes('"by"'));
  assert.equal(k.phone(x).options, null);
  const at = k.phone(judge).options.findIndex((o) => o.text === card);
  k.tap(x, "vote", at);
  assert.equal(k.tv().step, "vote", "only the judge");
  k.tap(judge, "vote", at);
  assert.deepEqual(k.tv().options[at], { text: card, by: x, n: 1, won: true });
  assert.equal(k.phone(x).score, 1);
  k.ring();
  assert.notEqual(k.tv().judge, judge);
  assert.ok(k.players.every((p) => k.phone(p).hand.length === HAND));
});

test("Fill in the blank: when the judge leaves everyone has their card back and the next one judges", () => {
  for (const step of ["play", "vote"]) {
    const k = kit(blank, ["a", "b", "c", "d"], { random: seeded(7) }), judge = k.tv().judge, x = k.players.find((p) => p !== judge), card = k.phone(x).hand[0];
    k.tap(x, "play", card);
    if (step === "vote") k.host("next");
    k.leave(judge);
    const v = k.tv();
    assert.equal(v.step, "play");
    assert.ok(v.judge && v.judge !== judge && v.played.length === 0);
    assert.ok(k.phone(x).hand.includes(card));
    assert.ok(k.players.every((p) => k.phone(p).hand.length === HAND));
  }
});

test("a deck that runs out never gives two people the same card", () => {
  let last, used = [];
  for (let g = 0; g < 4; g++) {
    const k = kit(blank, [..."abcdefghij"], { last, used, how: { adult: true }, random: seeded(g + 1) });
    for (let i = 0; !k.done && i < 60; i++) { if (k.tv().step === "play") assert.ok(unique(k.players.flatMap((p) => k.phone(p).hand))); k.ring(); }
    last = k.state; used = k.used;
  }
});

test("Worst advice: everyone votes, never for their own, and may write one", () => {
  const k = kit(advice, three, { random: seeded(3) }), card = k.phone("b").hand[1];
  assert.equal(k.tv().judge, null);
  k.tap("a", "own", "  "); assert.equal(k.phone("a").played, null);
  k.tap("a", "own", "  Sell   the house "); k.tap("b", "play", card); k.tap("c", "play", k.phone("c").hand[0]);
  const at = (t) => k.tv().options.findIndex((o) => o.text === t), mine = at("Sell the house");
  assert.ok(mine >= 0);
  k.tap("a", "vote", mine); assert.deepEqual(k.tv().voted, []);
  k.tap("a", "vote", at(card)); k.tap("c", "vote", at(card)); k.tap("b", "vote", mine);
  assert.equal(k.tv().step, "show");
  assert.deepEqual(["a", "b", "c"].map((p) => k.phone(p).score), [1, 2, 0]);
  assert.deepEqual(k.tv().options.filter((o) => o.won).map((o) => o.by), ["b"]);
  const f = kit(blank, three, { random: seeded(3) }), x = f.players.find((p) => p !== f.tv().judge);
  f.tap(x, "own", "Anything"); assert.equal(f.phone(x).played, null, "only in Worst advice");
});

const adultText = {
  say: () => import("../lib/games/sayCards.ts").then((m) => m.ADULT.map((c) => c.word)),
  mime: () => import("../lib/games/mimeCards.ts").then((m) => m.ADULT.map((c) => c.word)),
  lost: () => import("../lib/games/lostCards.ts").then((m) => m.ADULT.map((c) => c.a)),
  alibi: () => import("../lib/games/alibiCards.ts").then((m) => m.ADULT.crimes),
  plead: () => import("../lib/games/pleadCards.ts").then((m) => m.ADULT.claims),
  who: () => import("../lib/games/whoCards.ts").then((m) => m.ADULT.map((c) => c.name)),
  fib: () => import("../lib/games/fibCards.ts").then((m) => m.ADULT.map((c) => c.q)),
  dare: async () => [...TRUTHS.adult, ...DARES.adult].map((t) => t.split("{x}")[0]).filter((t) => t.length > 12),
  blank: () => import("../lib/games/blankCards.ts").then((m) => [...m.BLANKS.wild.prompts, ...m.BLANKS.wild.cards]),
  advice: () => import("../lib/games/adviceCards.ts").then((m) => [...m.ADULT.prompts, ...m.ADULT.cards]),
  liar: () => import("../lib/games/liarWords.ts").then((m) => m.PAIRS.adult.flatMap(([, a, b]) => [a, b])),
};
test("18+ cards come out when they were asked for, and never otherwise", async () => {
  assert.deepEqual(GAMES.filter((g) => g.adult).map((g) => g.id).sort(), Object.keys(adultText).sort());
  for (const [id, text] of Object.entries(adultText)) {
    const cards = await text(), game = (await import(`../lib/games/${id}.ts`)).default;
    assert.ok(unique(cards), `${id}: the same card twice`);
    const hot = (how, last, seed) => {
      const k = kit(game, ["a", "b", "c", "d"], { how, last, random: seeded(seed) });
      for (let i = 0; i < 3; i++) k.host?.("next");
      const seen = JSON.stringify(k.state);
      return { state: k.state, is: cards.some((c) => seen.includes(JSON.stringify(c).slice(1, -1))) };
    };
    const yes = hot({ adult: true }, undefined, 3);
    assert.equal(yes.state.adult, true, id);
    if (id !== "dare") assert.ok(yes.is, `${id}: no 18+ card was dealt`);
    // Off again for the next round, even when it asks for the wild ones by name.
    for (let seed = 1; seed < 12; seed++) for (const heat of ["wild", "adult", undefined]) assert.ok(!hot({ adult: false, heat }, yes.state, seed).is, `${id}: an 18+ card in a normal game`);
  }
});
test("18+ decks are big enough and fit their boxes", async () => {
  const { ADULT: say } = await import("../lib/games/sayCards.ts"), { ADULT: lost } = await import("../lib/games/lostCards.ts"), { ADULT: fib } = await import("../lib/games/fibCards.ts"), { ADULT: advice } = await import("../lib/games/adviceCards.ts"), { PAIRS } = await import("../lib/games/liarWords.ts");
  for (const c of say) assert.ok(c.ban.length === 5 && c.ban.every((b) => b && !c.word.toLowerCase().includes(b.toLowerCase())), c.word);
  for (const kind of new Set(lost.map((x) => x.kind))) assert.ok(lost.filter((x) => x.kind === kind).length >= 7, kind);
  for (const f of fib) { assert.equal(f.lies.length, 3, f.q); assert.ok(unique([f.a, ...f.lies]) && [f.a, ...f.lies].every((x) => x.length <= 60), f.q); }
  assert.ok(advice.prompts.length >= 48 && advice.cards.length >= 90 && TRUTHS.adult.length >= 40 && DARES.adult.length >= 40 && PAIRS.adult.length >= 40);
  for (const t of [...advice.prompts, ...advice.cards]) assert.ok(t.length <= 90, t);
});
