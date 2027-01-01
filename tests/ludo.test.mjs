import test from "node:test";
import assert from "node:assert/strict";
import ludo, { HOME } from "../lib/games/ludo.ts";
import { kit, seeded } from "./gameKit.mjs";

/** A table where the dice are chosen. */
function table(n = 2) {
  let dice = 1;
  const k = kit(ludo, ["a", "b", "c", "d"].slice(0, n), { random: () => (dice - 1) / 6 + 0.01 });
  k.state.turn = 0;
  const seat = (id) => k.state.seats.find((s) => s.id === id);
  const who = () => k.state.seats[k.state.turn].id;
  return { k, seat, who, roll: (d) => { dice = d; k.tap(who(), "roll"); }, move: (t) => k.tap(who(), "move", t), on: () => k.ring() };
}

test("only a six opens the yard, and a six rolls again", () => {
  const { k, seat, who, roll, move, on } = table();
  roll(5);
  assert.equal(k.state.note, "stuck");
  on();
  assert.equal(who(), "b");
  roll(6); move(0); on();
  assert.equal(seat("b").at[0], 0);
  assert.equal(who(), "b");
  assert.equal(k.state.step, "roll");
});

test("landing on someone sends them back and earns another roll, but not on a star or their start", () => {
  const { k, seat, who, roll, move, on } = table();
  // Two play across the table, so b's 0 is a's 26.
  seat("a").at = [20, null, null, null];
  seat("b").at = [23 - 26 + 52, null, null, null];
  roll(3);
  move(0);
  assert.equal(seat("b").at[0], null);
  assert.equal(k.blinks, 1);
  on();
  assert.equal(who(), "a");
  seat("a").at = [20, null, null, null];
  seat("b").at = [0, 34 - 26, null, null];
  roll(6); move(0);
  assert.equal(seat("b").at[0], 0);
  on();
  seat("a").at = [30, null, null, null];
  roll(4); move(0);
  assert.equal(seat("b").at[1], 8);
  assert.equal(seat("a").at[0], 34);
});

test("a token on another's home stretch square can't be hit from outside", () => {
  const { k, seat, roll, move } = table();
  seat("a").at = [51, null, null, null];
  seat("b").at = [51 - 26 - 2, null, null, null];
  k.state.turn = 1;
  roll(2); move(0);
  assert.equal(seat("a").at[0], 51);
});

test("home needs the exact number, and rolls again", () => {
  const { k, seat, who, roll, move, on } = table();
  seat("a").at = [53, 10, null, null];
  roll(4);
  assert.deepEqual(k.state.can, [1]);
  move(0);
  assert.equal(seat("a").at[0], 53);
  move(1); on();
  k.state.turn = 0;
  roll(3); move(0);
  assert.equal(seat("a").at[0], HOME);
  on();
  assert.equal(who(), "a");
});

test("the only move there is gets made by itself, and a real choice is left to the player", () => {
  const { k, seat, roll, on } = table();
  seat("a").at = [10, null, null, 53];
  roll(4);
  assert.equal(k.phone("a").choices, undefined);
  on();
  assert.deepEqual(seat("a").at, [14, null, null, 53]);
  // Four in the yard, or two on one square, are one choice.
  for (const [at, dice] of [[[null, null, null, null], 6], [[20, 20, null, null], 2]]) {
    k.state.turn = 0; k.state.step = "roll"; seat("a").at = at;
    roll(dice);
    assert.ok(k.state.only);
  }
  k.state.turn = 0; k.state.step = "roll"; seat("a").at = [20, 30, null, null]; seat("b").at = [23 - 26 + 52, null, null, null];
  roll(3);
  assert.ok(!k.state.only);
  assert.deepEqual(k.phone("a").choices, [{ token: 0, title: "Capture B" }, { token: 1, title: "Move three steps" }]);
});

test("the third six in a row loses the turn and moves nothing", () => {
  const { k, seat, who, roll, move, on } = table();
  roll(6); move(0); on(); roll(6); move(0); on(); roll(6);
  assert.equal(k.state.note, "sixes");
  assert.equal(seat("a").at[0], 6);
  on();
  assert.equal(who(), "b");
  assert.equal(k.state.sixes, 0);
});

test("the last one left is placed, everyone finished is skipped", () => {
  const { k, seat, who, roll, move, on } = table(3);
  seat("a").at = [56, 56, 56, 55];
  roll(1); move(3); on();
  assert.deepEqual(k.state.rank, ["a"]);
  assert.equal(who(), "b");
  roll(1); on(); roll(1); on();
  assert.equal(who(), "b");
  seat("b").at = [56, 56, 56, 55];
  roll(1); move(3);
  assert.ok(k.done);
  assert.deepEqual(k.state.rank, ["a", "b", "c"]);
  assert.equal(k.state.wins.a, 1);
});

test("nobody can roll or move for someone else, and a player who leaves doesn't stop the game", () => {
  const { k, who, roll } = table(3);
  k.tap("b", "roll");
  assert.equal(k.state.step, "roll");
  roll(6);
  k.tap("b", "move", 0);
  assert.equal(k.state.step, "move");
  k.leave("a");
  assert.equal(who(), "b");
  assert.equal(k.state.step, "roll");
  k.leave("c");
  assert.ok(k.done);
  assert.deepEqual(k.state.rank, ["b"]);
});

test("whole games left to the clock always end, with every token where the rules allow", () => {
  for (let g = 0; g < 40; g++) {
    const n = 2 + (g % 3), k = kit(ludo, ["a", "b", "c", "d"].slice(0, n), { random: seeded(g * 97 + 5) });
    let turns = 0;
    while (!k.done && turns++ < 20_000) {
      k.ring();
      const taken = {};
      for (const s of k.state.seats) for (const at of s.at) {
        assert.ok(at === null || (at >= 0 && at <= HOME));
        if (at === null || at > 50) continue;
        const q = ({ red: 0, green: 13, yellow: 26, blue: 39 }[s.colour] + at) % 52;
        if (![0, 8, 13, 21, 26, 34, 39, 47].includes(q)) { assert.ok(!taken[q] || taken[q] === s.id, "two colours on one square"); taken[q] = s.id; }
      }
    }
    assert.ok(k.done);
    assert.equal(k.state.rank.length, n);
  }
});
