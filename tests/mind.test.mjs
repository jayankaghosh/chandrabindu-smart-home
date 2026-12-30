import test from "node:test";
import assert from "node:assert/strict";
import mind, { RANGES } from "../lib/games/mind.ts";
import { GAMES, playersText } from "../lib/games/catalog.ts";
import { Room } from "../lib/games/room.ts";
import { kit, seeded } from "./gameKit.mjs";

/** Both numbers in, `a` to start. */
function begun(a = 55, b = 812, range = 1000) {
  const k = kit(mind, ["a", "b"], { how: { range }, last: { range, first: "b", secret: {}, wins: {} } });
  k.tap("a", "pick", a);
  k.tap("b", "pick", b);
  assert.equal(k.state.turn, "a");
  return k;
}

test("exactly two play, and the range is one of three", () => {
  const g = GAMES.find((x) => x.id === "mind");
  assert.deepEqual([g.min, g.max, playersText(g)], [2, 2, "2 players"]);
  for (const range of RANGES) assert.equal(kit(mind, ["a", "b"], { how: { range } }).state.range, range);
  for (const range of [50, "100", null, 1e9]) assert.equal(kit(mind, ["a", "b"], { how: { range } }).state.range, 100);
});

test("a number must be whole and in the range, and can't be changed", () => {
  const k = kit(mind, ["a", "b"]);
  for (const n of [0, 101, -4, 5.5, "55", null, NaN, undefined]) k.tap("a", "pick", n);
  assert.deepEqual(k.state.secret, {});
  k.tap("a", "pick", 100);
  k.tap("a", "pick", 7);
  assert.equal(k.state.secret.a, 100);
  assert.equal(k.state.step, "pick");
  k.tap("b", "pick", 1);
  assert.equal(k.state.step, "guess");
});

test("nobody's number leaves the hub before the end, except to its owner", () => {
  const k = kit(mind, ["a", "b"], { how: { range: 10000 } });
  const kept = () => {
    const tv = JSON.stringify(k.tv()), a = JSON.stringify(k.phone("a")), b = JSON.stringify(k.phone("b"));
    assert.doesNotMatch(tv, /7341|2918/);
    assert.doesNotMatch(a, /2918/);
    assert.doesNotMatch(b, /7341/);
  };
  k.tap("a", "pick", 7341);
  kept();
  assert.equal(k.phone("a").mine, 7341);
  assert.equal(k.phone("b").mine, null);
  assert.ok(k.phone("b").theirsReady);
  k.tap("b", "pick", 2918);
  kept();
  for (const n of [5000, 5000, 2000, 8000]) { k.tap(k.state.turn, "guess", n); kept(); }
  k.ring();
  kept();
  while (!k.done) { const id = k.state.turn; k.tap(id, "guess", id === "a" ? 2918 : k.phone("b").from); }
  assert.deepEqual(k.tv().numbers, { a: 7341, b: 2918 });
  assert.deepEqual(k.phone("a").numbers, k.phone("b").numbers);
});

test("higher and lower narrow what is left, in turns, and the first to find it wins at once", () => {
  const k = begun(55, 812);
  k.tap("a", "guess", 500);
  assert.deepEqual(k.tv().said, { by: "a", n: 500, say: "higher" });
  assert.deepEqual([k.phone("a").from, k.phone("a").to], [501, 1000]);
  k.tap("b", "guess", 65);
  assert.deepEqual(k.tv().said, { by: "b", n: 65, say: "lower" });
  k.tap("a", "guess", 900);
  k.tap("b", "guess", 45);
  assert.deepEqual(k.tv().players.map((p) => [p.from, p.to, p.tries]), [[501, 899, 2], [46, 64, 2]]);
  k.tap("a", "guess", 812);
  assert.ok(k.done);
  assert.equal(k.tv().winner, "a");
  assert.deepEqual(k.tv().wins, { a: 1 });
  assert.equal(k.blinks, 1);
  k.tap("b", "guess", 55);
  assert.equal(k.state.winner, "a");
});

test("a guess out of turn, or one already ruled out, is refused and costs nothing", () => {
  const k = begun(55, 812);
  k.tap("b", "guess", 55);
  assert.equal(k.state.guesses.length, 0);
  k.tap("a", "guess", 500);
  k.tap("b", "guess", 500);
  for (const n of [500, 1, 1001, 0, 600.5, "600", { n: 600 }]) k.tap("a", "guess", n);
  assert.equal(k.state.guesses.length, 2);
  assert.equal(k.state.turn, "a");
  k.tap("a", "guess", 501);
  assert.equal(k.state.guesses.length, 3);
});

test("the start goes back and forth, and scores and the range carry on", () => {
  let k = kit(mind, ["a", "b"], { how: { range: 10000 }, random: seeded(3) });
  const firsts = [k.state.first];
  for (let i = 0; i < 3; i++) {
    k.tap("a", "pick", 5);
    k.tap("b", "pick", 5);
    k.tap(k.state.turn, "guess", 5);
    k = kit(mind, ["a", "b"], { last: k.state });
    firsts.push(k.state.first);
  }
  const [x, y] = firsts;
  assert.notEqual(x, y);
  assert.deepEqual(firsts, [x, y, x, y]);
  assert.deepEqual(k.state.wins, { [x]: 2, [y]: 1 });
  assert.equal(k.state.range, 10000);
  // The one who began is gone: the loser, still here, begins against the newcomer.
  const last = { range: 100, first: "gone", winner: "gone", secret: { gone: 1, b: 2 }, wins: { gone: 1 } };
  assert.equal(kit(mind, ["c", "b"], { last }).state.first, "b");
});

test("nobody at the phone: a number is picked, and the turn moves on", () => {
  const k = kit(mind, ["a", "b"]);
  k.tap("a", "pick", 40);
  k.ring();
  assert.equal(k.state.step, "guess");
  assert.equal(k.state.secret.a, 40);
  assert.ok(k.state.secret.b >= 1 && k.state.secret.b <= 100);
  const id = k.state.turn;
  k.ring();
  assert.notEqual(k.state.turn, id);
  assert.equal(k.tv().slept, id);
  assert.equal(k.state.guesses.length, 0);
});

test("when one of the two leaves, the room ends the game for both", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const room = new Room({ load: async () => mind, lights: { use() {}, blink() {} } }), seen = [];
  room.attach({ host: true }, (json) => seen.push(JSON.parse(json)));
  await room.host({ do: "pick", game: "mind" });
  const [a, b] = ["Riya", "Arjun"].map((name) => room.idOf(room.join({ name, code: room.code }).token));
  room.attach({ player: b }, (json) => (seen.b = JSON.parse(json)));
  assert.equal(await room.host({ do: "start", how: { range: 1000 } }), null);
  t.mock.timers.tick(40);
  assert.equal(seen.at(-1).view.range, 1000);
  assert.ok(seen.b.endsIt);
  room.leave(a);
  t.mock.timers.tick(40);
  assert.equal(seen.at(-1).short, "Riya");
  assert.equal(seen.at(-1).view, null);
  assert.equal(seen.b.short, "Riya");
});

test("on Tricky one answer about your number may be a lie, once, and nobody is told before the end", () => {
  const k = kit(mind, ["a", "b"], { how: { range: 1000, level: "hard" }, last: { range: 1000, first: "b", secret: {}, wins: {}, lies: null } });
  k.tap("a", "pick", 55);
  k.tap("b", "pick", 812);
  k.tap("b", "lie");
  k.tap("b", "lie");
  assert.equal(k.phone("b").lie, "kept");
  k.tap("b", "lie");
  k.tap("a", "lie");
  assert.deepEqual([k.phone("a").lie, k.phone("b").lie], ["kept", "next"]);
  k.tap("a", "guess", 500);
  assert.deepEqual(k.tv().said, { by: "a", n: 500, say: "lower" });
  assert.equal(k.phone("b").lie, "told");
  for (const v of [k.tv(), k.phone("a")]) assert.doesNotMatch(JSON.stringify(v), /"lie":true|"told":\[\{|"next"|"lie":"told"/);
  k.tap("b", "guess", 500);
  k.tap("b", "lie");
  assert.equal(k.phone("b").lie, "told");
  // Whoever doesn't believe it may guess outside what the answers left.
  k.tap("a", "guess", 700);
  assert.deepEqual(k.tv().said, { by: "a", n: 700, say: "higher" });
  assert.ok(k.phone("a").odd);
  assert.deepEqual([k.phone("a").from, k.phone("a").to], [1, 1000]);
  k.tap("b", "guess", 60);
  k.tap("a", "guess", 812);
  assert.equal(k.tv().winner, "a");
  assert.deepEqual(k.tv().told, [{ by: "b", n: 500 }]);
});

test("a number found is always said to be found, and on Relaxed nobody may lie", () => {
  const k = begun(55, 812);
  k.tap("b", "lie");
  assert.equal(k.phone("b").lie, null);
  k.tap("a", "guess", 500);
  assert.equal(k.tv().said.say, "higher");
  const t = kit(mind, ["a", "b"], { how: { range: 100, level: "hard" } });
  t.tap("a", "pick", 5);
  t.tap("b", "pick", 5);
  const id = t.state.turn, them = id === "a" ? "b" : "a";
  t.tap(them, "lie");
  t.tap(id, "guess", 5);
  assert.equal(t.tv().winner, id);
  assert.deepEqual(t.tv().told, []);
});
