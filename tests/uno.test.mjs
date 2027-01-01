import test from "node:test";
import assert from "node:assert/strict";
import uno, { COLOURS, DECK } from "../lib/games/uno.ts";
import { GAMES, playersText } from "../lib/games/catalog.ts";
import { Room } from "../lib/games/room.ts";
import { kit, seeded } from "./gameKit.mjs";

const IDS = "abcdefghij".split("");
/** A table where everyone's cards are chosen. The first player is to act on `top`. */
function table(hands, { top = "r5", colour = top[0], pile = ["b1", "b2", "b3", "b4", "b6", "b7", "b8"], heap = [] } = {}) {
  const ids = Object.keys(hands), k = kit(uno, ids, { random: seeded(1) });
  Object.assign(k.state, { order: ids, dir: 1, turn: ids[0], step: "play", drawn: null, hands, pile, heap: [...heap, top], colour, said: [], open: null, last: null });
  return { ...k, k, s: k.state, play: (id, card, c) => k.tap(id, "play", { card, colour: c, turns: k.state.turns }) };
}
/** Everything a penalty deals, card by card. */
const dealOut = (k) => { while (k.state.step === "take") k.ring(); };
const count = (s) => s.pile.length + s.heap.length + Object.values(s.hands).flat().length;
/** Deals until the first card is the one wanted. */
function dealt(n, wanted) {
  for (let i = 1; i < 5000; i++) { const k = kit(uno, IDS.slice(0, n), { random: seeded(i * 7919) }); if (wanted(k.state.heap[0])) return k; }
  throw new Error("never dealt");
}

test("108 cards, seven each, 2 to 10 players", () => {
  assert.equal(DECK.length, 108);
  const n = (f) => DECK.filter(f).length;
  assert.deepEqual([n((c) => c === "r0"), n((c) => c === "g7"), n((c) => c === "bs"), n((c) => c === "yr"), n((c) => c === "rd"), n((c) => c === "w"), n((c) => c === "wf")], [1, 2, 2, 2, 2, 4, 4]);
  const g = GAMES.find((x) => x.id === "uno");
  assert.equal(playersText(g), "2 to 10 players");
  const k = dealt(10, (c) => /\d/.test(c));
  assert.ok(Object.values(k.state.hands).every((h) => h.length === 7));
  assert.equal(count(k.state), 108);
});

test("the first card does what it says", () => {
  const first = (n, f) => { const k = dealt(n, f), s = k.state, i = s.order.indexOf(s.dealer); return { k, s, after: (d) => s.order[(i + d + n) % n] }; };
  let t = first(4, (c) => /\d/.test(c));
  assert.equal(t.s.turn, t.after(1));
  t = first(4, (c) => c[1] === "s");
  assert.equal(t.s.turn, t.after(2));
  t = first(4, (c) => c[1] === "d");
  assert.equal(t.s.turn, t.after(2));
  dealOut(t.k);
  assert.equal(t.s.hands[t.after(1)].length, 9);
  t = first(4, (c) => c[1] === "r");
  assert.deepEqual([t.s.turn, t.s.dir], [t.s.dealer, -1]);
  t = first(2, (c) => c[1] === "r");
  assert.equal(t.s.turn, t.s.dealer);
  for (let i = 1; i < 400; i++) assert.notEqual(kit(uno, ["a", "b"], { random: seeded(i * 31) }).state.heap[0], "wf");
  // A wild: the first player names the colour, and then plays.
  t = first(3, (c) => c === "w");
  const id = t.s.turn;
  assert.equal(id, t.after(1));
  assert.deepEqual(t.k.phone(id).can, []);
  t.k.tap(id, "draw");
  t.k.tap(t.after(2), "colour", "g");
  t.k.tap(id, "colour", "purple");
  assert.equal(t.s.step, "colour");
  t.k.tap(id, "colour", "g");
  assert.deepEqual([t.s.step, t.s.colour, t.s.turn], ["play", "g", id]);
});

test("colour, number or symbol, in turn, and only cards that are held", () => {
  const t = table({ a: ["r9", "g5", "g6", "bs"], b: ["b9", "y1"], c: ["y2", "y3"] });
  assert.deepEqual(t.phone("a").can.sort(), ["g5", "r9"]);
  t.play("b", "b9");
  for (const card of ["g6", "bs", "r1", "w", null, 5, ["r9"]]) t.play("a", card);
  t.tap("a", "play", { card: "r9", turns: t.s.turns - 1 });
  t.tap("a", "play");
  assert.equal(t.s.hands.a.length, 4);
  t.play("a", "g5");
  assert.deepEqual([t.s.heap.at(-1), t.s.colour, t.s.turn], ["g5", "g", "b"]);
  const same = table({ a: ["bs", "y1"], b: ["b1"] }, { top: "rs" });
  assert.deepEqual(same.phone("a").can, ["bs"]);
});

test("skip, reverse and draw two, without stacking", () => {
  let t = table({ a: ["rs", "g1", "g2"], b: ["b9"], c: ["y2"] });
  t.play("a", "rs");
  assert.deepEqual([t.s.turn, t.s.last.hit], ["c", "b"]);
  t = table({ a: ["rr", "g1", "g2"], b: ["b9"], c: ["y2"] });
  t.play("a", "rr");
  assert.deepEqual([t.s.turn, t.s.dir], ["c", -1]);
  t = table({ a: ["rr", "g1", "g2"], b: ["b9"] });
  t.play("a", "rr");
  assert.equal(t.s.turn, "a");
  t = table({ a: ["rd", "g1", "g2"], b: ["yd", "b9"], c: ["y2", "y4"] });
  t.play("a", "rd");
  assert.equal(t.s.turn, "c");
  dealOut(t.k);
  assert.equal(t.s.hands.b.length, 4);
});

test("a penalty comes one card at a time, and nobody plays until it is done", () => {
  const t = table({ a: ["rd", "g1", "g2"], b: ["yd", "b9"], c: ["r2", "y4"] });
  t.play("a", "rd");
  assert.deepEqual([t.s.step, t.tv().taking, t.s.hands.b.length], ["take", { id: "b", left: 2, of: 2 }, 2]);
  assert.deepEqual(t.phone("c").can, []);
  t.play("c", "r2");
  t.tap("c", "draw");
  assert.equal(t.s.hands.c.length, 2);
  t.k.ring();
  assert.deepEqual([t.s.hands.b.length, t.tv().drew, t.phone("b").fresh, t.phone("c").fresh], [3, { id: "b", n: 1 }, "b8", null]);
  t.k.ring(); t.k.ring();
  assert.deepEqual([t.s.hands.b.length, t.s.step, t.tv().taking, t.k.clock.ms], [4, "play", null, 30_000]);
  t.play("c", "r2");
  assert.equal(t.s.turn, "a");
});

test("caught while a penalty is being dealt: that one waits its turn. Whoever leaves takes theirs away", () => {
  const start = () => { const t = table({ a: ["rd", "g1"], b: ["b9", "b2"], c: ["y2", "y3"] }); t.play("a", "rd"); t.tap("c", "catch"); return t; };
  let t = start();
  assert.deepEqual(t.s.owed.map((o) => o.id), ["b", "a"]);
  dealOut(t.k);
  assert.deepEqual([t.s.hands.b.length, t.s.hands.a.length, t.s.turn, t.s.step], [4, 3, "c", "play"]);
  t = start();
  t.k.leave("b");
  dealOut(t.k);
  assert.deepEqual([t.s.hands.a.length, t.s.turn, t.s.step], [3, "c", "play"]);
  // The one who is to play next leaves in the middle.
  t = start();
  t.k.leave("c");
  dealOut(t.k);
  assert.deepEqual([t.s.hands.b.length, t.s.turn, t.s.step], [4, "a", "play"]);
  // Nobody is owed any more: play goes on at once.
  t = table({ a: ["rd", "g1", "g2"], b: ["b9"], c: ["y2"] });
  t.play("a", "rd");
  t.k.leave("b");
  assert.deepEqual([t.s.step, t.s.turn, t.k.clock.ms], ["play", "c", 30_000]);
});

test("wilds need a colour, and a draw four only when none of the colour is held", () => {
  let t = table({ a: ["w", "g1", "g2"], b: ["b9", "b2"], c: ["y2"] });
  t.play("a", "w");
  t.play("a", "w", "pink");
  assert.equal(t.s.turn, "a");
  t.play("a", "w", "y");
  assert.deepEqual([t.s.colour, t.s.turn], ["y", "b"]);
  assert.deepEqual(t.phone("b").can, []);
  t = table({ a: ["wf", "r1", "g2"], b: ["b9"], c: ["y2"] });
  t.play("a", "wf", "g");
  assert.equal(t.s.turn, "a");
  // The same number in another colour doesn't stop it.
  t = table({ a: ["wf", "g5", "g2"], b: ["b9"], c: ["y2"] });
  t.play("a", "wf", "g");
  dealOut(t.k);
  assert.deepEqual([t.s.turn, t.s.hands.b.length, t.s.colour, t.k.blinks], ["c", 5, "g", 1]);
});

test("a drawn card may be played at once, or kept; else the turn passes", () => {
  let t = table({ a: ["r1", "g1"], b: ["b9"] }, { pile: ["r7"] });
  t.tap("a", "draw");
  assert.equal(t.s.step, "drawn");
  assert.deepEqual(t.phone("a").can, ["r7"]);
  t.play("a", "r1");
  t.tap("a", "draw");
  assert.equal(t.s.hands.a.length, 3);
  t.play("a", "r7");
  assert.deepEqual([t.s.turn, t.s.heap.at(-1)], ["b", "r7"]);
  t = table({ a: ["r1", "g1"], b: ["b9"] }, { pile: ["r7"] });
  t.tap("a", "draw");
  t.tap("b", "keep");
  assert.equal(t.s.turn, "a");
  t.tap("a", "keep");
  assert.equal(t.s.turn, "b");
  t = table({ a: ["r1", "g1"], b: ["b9"] }, { pile: ["b7"] });
  t.tap("a", "draw");
  assert.equal(t.s.turn, "b");
});

test("the discard pile comes back shuffled without its top, and with nothing to draw the turn passes", () => {
  let t = table({ a: ["g1", "g2"], b: ["b9"] }, { pile: [], heap: ["b1", "b2", "b3"] });
  t.tap("a", "draw");
  assert.deepEqual([t.s.heap, t.s.pile.length, t.s.hands.a.length], [["r5"], 2, 3]);
  t = table({ a: ["g1", "g2"], b: ["b9"] }, { pile: [] });
  t.tap("a", "draw");
  assert.deepEqual([t.s.turn, t.s.hands.a.length, t.s.last.took], ["b", 2, 0]);
});

test("Uno: said in time nobody can catch it, forgotten it costs two until the next player acts", () => {
  const start = () => table({ a: ["r1", "g1"], b: ["r9", "b9"], c: ["y2", "y3"] });
  let t = start();
  t.tap("b", "uno");
  t.tap("a", "uno");
  assert.deepEqual(t.s.said, ["a"]);
  t.play("a", "r1");
  t.tap("b", "catch");
  assert.equal(t.s.hands.a.length, 1);

  t = start();
  t.play("a", "r1");
  assert.equal(t.tv().open, "a");
  t.tap("a", "catch");
  t.tap("c", "catch");
  t.tap("b", "catch");
  dealOut(t.k);
  assert.equal(t.s.hands.a.length, 3);
  assert.equal(t.s.last.hit, "a");

  t = start();
  t.play("a", "r1");
  t.tap("a", "uno");
  t.tap("c", "catch");
  assert.equal(t.s.hands.a.length, 1);

  t = start();
  t.play("a", "r1");
  t.tap("b", "draw");
  t.tap("c", "catch");
  assert.equal(t.s.hands.a.length, 1);

  // Said with two in hand, and then drew instead: it has to be said again.
  t = start();
  t.tap("a", "uno");
  t.tap("a", "draw");
  assert.deepEqual(t.s.said, []);
});

test("the first empty hand wins, rounds add up, and the deal moves on", () => {
  const t = table({ a: ["rd"], b: ["b9"], c: ["y2"] });
  t.play("a", "rd");
  assert.ok(t.k.done);
  assert.deepEqual([t.tv().winner, t.tv().players[0].wins, t.s.step], ["a", 1, "end"]);
  t.tap("b", "draw");
  assert.equal(t.s.hands.b.length, 1);
  const again = kit(uno, ["a", "b", "c"], { last: t.s });
  assert.deepEqual(again.state.wins, { a: 1 });
  assert.equal(again.state.dealer, { a: "b", b: "c", c: "a" }[t.s.dealer]);
});

test("out of time: one is drawn and the turn passes", () => {
  const t = table({ a: ["r1", "g1"], b: ["r2", "b9"] }, { pile: ["r8", "r7"] });
  t.k.ctx.after(30_000, "turn");
  t.k.ring();
  assert.deepEqual([t.s.turn, t.s.hands.a.length, t.s.last.what], ["b", 3, "slept"]);
  t.tap("b", "draw");
  t.k.ring();
  assert.deepEqual([t.s.turn, t.s.hands.b.length], ["a", 3]);
  const w = dealt(3, (c) => c === "w");
  w.ring();
  assert.ok(COLOURS.includes(w.state.colour));
});

test("someone leaves: their cards go back in, and play goes on", () => {
  for (const [dir, to] of [[1, "b"], [-1, "d"]]) {
    const k = kit(uno, ["a", "b", "c", "d"], { random: seeded(5) });
    Object.assign(k.state, { turn: "a", dir, step: "play" });
    k.leave("a");
    assert.equal(k.state.turn, to);
    assert.equal(count(k.state), 108);
    k.leave(k.state.order.find((x) => x !== to));
    assert.equal(k.state.turn, to);
    assert.equal(k.tv().players.length, 2);
  }
});

test("no hand, and nothing of the pile, is ever sent to the TV or another phone", () => {
  for (const n of [2, 10]) {
    const k = dealt(n, (c) => c === "w" || /\d/.test(c)), s = k.state;
    const pub = ["step", "top", "laid", "colour", "dir", "turn", "turns", "taking", "drew", "last", "before", "open", "winner", "players"];
    for (let i = 0; i < 60 && !k.done; i++) {
      const tv = k.tv();
      assert.deepEqual(Object.keys(tv), pub);
      assert.ok(tv.players.every((p) => Object.keys(p).join() === "id,n,uno,wins"));
      // The only card named is one that lies face up.
      assert.ok(!tv.drew || Object.keys(tv.drew).join() === "id,n");
      if (tv.last?.card) assert.ok(s.heap.includes(tv.last.card));
      for (const id of s.order) {
        const { hand, can, fresh, ...rest } = k.phone(id);
        assert.deepEqual(rest, tv);
        assert.ok(fresh === null || (tv.drew.id === id && s.drew.card === fresh));
        assert.deepEqual([...hand].sort(), [...s.hands[id]].sort());
        if (id !== s.turn) assert.deepEqual(can, []);
      }
      if (s.step === "take") k.ring(); else if (s.step === "colour") k.tap(s.turn, "colour", "r"); else k.tap(s.turn, s.step === "drawn" ? "keep" : "draw");
    }
  }
});

test("whole rounds with 2 to 10 players end, and no card is ever lost", () => {
  for (let n = 2; n <= 10; n++) for (let r = 1; r <= 12; r++) {
    const rnd = seeded(n * 100 + r), k = kit(uno, IDS.slice(0, n), { random: rnd }), s = k.state;
    for (let i = 0; !k.done; i++) {
      assert.ok(i < 5000, "a round never ended");
      const id = s.turn, v = k.phone(id);
      if (s.step === "take") k.ring();
      else if (s.step === "colour") k.tap(id, "colour", "b");
      else if (v.can.length) { if (rnd() < 0.5) k.tap(id, "uno"); k.tap(id, "play", { card: v.can[0], colour: COLOURS[Math.floor(rnd() * 4)], turns: v.turns }); }
      else if (rnd() < 0.05) k.ring();
      else k.tap(id, "draw");
      if (s.open && rnd() < 0.5) k.tap(s.order.find((x) => x !== s.open), "catch");
      assert.equal(count(s), 108);
    }
  }
});

test("the room plays on while two are left, and ends it below that", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const room = new Room({ load: async () => uno, lights: { use() {}, blink() {} } });
  let tv;
  room.attach({ host: true }, (json) => (tv = JSON.parse(json)));
  await room.host({ do: "pick", game: "uno" });
  const [a, b] = ["Riya", "Arjun", "Dida"].map((name) => room.idOf(room.join({ name, code: room.code }).token));
  assert.equal(await room.host({ do: "start" }), null);
  room.leave(a);
  t.mock.timers.tick(40);
  assert.equal(tv.short, null);
  assert.equal(tv.view.players.length, 2);
  room.leave(b);
  t.mock.timers.tick(40);
  assert.equal(tv.short, "Arjun");
});
