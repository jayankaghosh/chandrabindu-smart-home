import test from "node:test";
import assert from "node:assert/strict";
import woods, { LOOKS, NIGHTS, SIZES, target } from "../lib/games/woods.ts";
import { PLACES } from "../lib/games/woodsPlaces.ts";
import { kit, seeded } from "./gameKit.mjs";

const people = (n) => [..."abcdefghijkl"].slice(0, n);
const room = (n, how = {}, seed = 3) => kit(woods, people(n), { random: seeded(seed), how: { level: "hard", ...how } });
/** Everyone in the camp hides at `at` (or somewhere safe), and the ghosts look at `look`. */
function night(k, look, at = {}) {
  if (k.state.step !== "hide") k.ring();
  const s = k.state, safe = s.open.filter((x) => !look.includes(x));
  for (const id of s.camp) k.tap(id, "tap", at[id] ?? safe.find((x) => x !== s.before[id]));
  for (const x of look) { const g = s.ghosts.find((id) => (s.picks[id] ?? []).length < LOOKS[s.night - 1]); k.tap(g, "tap", x); }
  if (s.step === "hide") k.ring();
}

test("places grow with the group, a quarter in each area, all different", () => {
  assert.equal(new Set(PLACES.map((p) => p.id)).size, 24);
  for (const [n, places] of [[4, 12], [8, 16], [10, 20], [12, 24]]) {
    const { places: got } = room(n).tv();
    assert.equal(new Set(got).size, places);
    for (const a of ["water", "camp", "village", "deep"]) assert.equal(got.filter((x) => PLACES.find((p) => p.id === x).area === a).length, places / 4);
  }
});

test("one ghost, and only the ghost's own phone says so", () => {
  const k = room(6), [ghost] = k.state.ghosts;
  assert.equal(k.state.ghosts.length, 1);
  for (const id of k.players) assert.equal(k.phone(id).ghost, id === ghost);
  k.ring();
  k.tap(ghost, "tap", k.state.open[0]);
  const tv = JSON.stringify({ ...k.tv(), players: 0, table: 0, done: 0 });
  assert.ok(!tv.includes(`"${ghost}"`));
  for (const id of k.state.camp) { const p = k.phone(id); assert.deepEqual([p.ghosts, p.taken], [[], []]); }
});

test("a camper can change their mind, but not hide in the same place twice running", () => {
  const k = room(5); k.ring();
  const s = k.state, [a] = s.camp, [x, y] = s.open;
  k.tap(a, "tap", x); k.tap(a, "tap", y);
  assert.deepEqual(s.picks[a], [y]);
  k.tap(a, "tap", "the moon"); assert.deepEqual(s.picks[a], [y]);
  k.ring(); k.ring();
  s.before[a] = s.open[0]; s.step = "dawn"; k.ring();
  s.before[a] = s.open[0];
  k.tap(a, "tap", s.open[0]);
  assert.equal(s.picks[a], undefined);
});

test("found once, they run; found again, they are caught and hunt along", () => {
  const k = room(6); k.ring();
  const s = k.state, [a] = s.camp, [ghost] = s.ghosts, x = s.open[0];
  night(k, [x], { [a]: x });
  assert.deepEqual(s.hunt, [{ at: x, who: [{ id: a, how: "ran" }] }]);
  assert.equal(k.phone(a).met, null, "a phone doesn't tell before the TV has");
  k.ring();
  assert.deepEqual([s.camp.includes(a), k.phone(a).met.how, s.escapes[a]], [true, "ran", 0]);
  k.ring();
  const y = s.open.find((p) => p !== s.before[a]), had = s.scores[ghost] ?? 0;
  night(k, [y], { [a]: y });
  k.ring();
  assert.ok(s.ghosts.includes(a) && s.caught.includes(a) && !s.camp.includes(a));
  assert.ok(s.scores[ghost] >= had + 2);
  k.ring();
  assert.deepEqual(k.phone(a).ghosts, [ghost, a]);
});

test("the clue is true, and the fog takes places as the nights go by", () => {
  const k = room(8); let last = 99;
  while (k.state.step !== "over") {
    if (k.state.step === "hide") { assert.ok(k.state.open.length < last || k.state.night === 1); last = k.state.open.length; }
    if (k.state.step === "dawn" && k.state.camp.length) assert.ok(k.state.camp.some((id) => PLACES.find((p) => p.id === k.state.before[id]).area === k.state.clue));
    k.ring();
  }
  assert.ok(k.state.won && k.tv().first);
  k.ring(); assert.ok(k.done);
});

test("nights end early once everyone has tapped, and always leave two places safe", () => {
  const k = room(12), s = k.state;
  k.ring(); s.night = 5; s.ghosts = people(12).slice(0, 8); s.camp = people(12).slice(8); s.open = s.places.slice(0, 5);
  for (const g of s.ghosts) for (const x of s.open) k.tap(g, "tap", x);
  assert.equal(new Set(s.ghosts.flatMap((g) => s.picks[g] ?? [])).size, 3);
  assert.equal(s.step, "hide");
  for (const c of s.camp) k.tap(c, "tap", s.open[4]);
  assert.equal(s.step, "hunt");
});

test("leaving: the last ghost is replaced, and an empty camp is over", () => {
  const k = room(5); k.ring();
  k.leave(k.state.ghosts[0]);
  assert.equal(k.state.ghosts.length, 1); assert.equal(k.state.camp.length, 3);
  for (const id of [...k.state.camp]) k.leave(id);
  assert.equal(k.state.step, "over"); assert.equal(k.state.won, "ghosts");
});

test("a pause doesn't eat the hunt, and the ghost is someone new next time", () => {
  const k = room(4); k.ring(); k.ring();
  const t = k.state.t0; k.back(5000); assert.equal(k.state.t0, t + 5000);
  const first = k.state.been.at(-1), again = woods.start(k.ctx, k.state, {});
  assert.notEqual(again.ghosts[0], first);
});

test("fair at every size: camp and ghosts each win about half, and nobody is done for by the third night", () => {
  for (const n of Object.keys(SIZES).map(Number)) {
    let won = 0, early = 0; const T = 500, r = seeded(n * 101);
    for (let i = 0; i < T; i++) {
      const k = kit(woods, people(n), { random: r, how: { level: "hard" } });
      while (k.state.step !== "over") k.ring();
      if (k.state.won === "camp") won++; else if (k.state.night <= 3) early++;
    }
    assert.ok(won / T > 0.4 && won / T < 0.62, `${n} players: the camp wins ${won} of ${T}`);
    assert.ok(early / T < 0.06, `${n} players: over by the third night ${early} times`);
    assert.ok(target({ camp: people(n - 1), caught: [] }) >= 2 && NIGHTS === 5);
  }
});
