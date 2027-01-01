// A guest's phone reaches the games and nothing else, and only from the home Wi-Fi.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { safeNext } from "../components/pages.ts";
import { GAMES, HEADS, findGames, offers, suits, surprise, tags } from "../lib/games/catalog.ts";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "app/api/games");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("every games route is for the home Wi-Fi only, and all but a guest's ask who it is, before anything else", () => {
  const routes = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith("route.ts"));
  assert.equal(routes.length, 9);
  const guest = { "act/route.ts": 1, "join/route.ts": 1, "photo/[id]/route.ts": 1 };
  for (const f of routes) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    const handlers = src.match(/export async function (GET|POST|PUT|DELETE)/g) ?? [];
    const checked = src.match(/export async function \w+\([^)]*\) \{\n(  const host = [^\n]+\n)?  const denied = homeOnly\(req\)[^\n]*\n  if \(denied\) return denied;/g) ?? [];
    assert.ok(handlers.length && checked.length === handlers.length, f);
    if (f.startsWith("made/")) {
      // Pictures ask. A beep can't: a TV's sound player has no way to say who it is.
      assert.match(src, /homeOnly\(req\) \?\? \(params\.name\.endsWith\("\.wav"\) \? null : guard\(\)\);/);
      continue;
    }
    const signedIn = /homeOnly\(req\) \?\? (guard\(\)|\(host \? guard\(\) : null\));/.test(src);
    assert.equal(signedIn, !guest[f], f);
  }
});

test("the shelf and the room never pull in a game's own code", () => {
  for (const f of ["components/games/Host.tsx", "components/games/Phone.tsx", "components/games/shelf.tsx", "lib/games/catalog.ts", "lib/games/room.ts", "lib/games/hub.ts"]) {
    for (const g of GAMES) assert.doesNotMatch(read(f), new RegExp(`from "\\./${g.id}`), `${f} imports ${g.id}`);
  }
});

test("signing in on the TV comes back to Game Nights", () => {
  assert.equal(safeNext("/games"), "/games");
});

test("a game is found by its name, by a few of its letters, or by what it is about", () => {
  const ids = (t) => findGames(t).map((g) => g.id);
  assert.equal(ids("t")[0], "tambola");
  assert.deepEqual(ids("Stack the"), ["tower"]);
  assert.deepEqual(ids("stackth"), ["tower"]);
  assert.deepEqual(ids("housie"), ["tambola"]);
  assert.ok(ids("party").includes("liar") && !ids("party").includes("mind"));
  assert.deepEqual(ids("zzz"), []);
  assert.equal(ids("").length, GAMES.length);
});

test("the shelf only offers what narrows it down, and learns from the house", () => {
  const night = tags({ people: 5, games: { uno: { n: 3, at: 9 }, liar: { n: 1, at: 5 } } }, 21), day = tags({ games: {} }, 11);
  const names = (all, on = []) => offers(all, on).map((t) => t.name);
  assert.ok(names(night).slice(0, 2).includes("Party night"));
  assert.ok(!names(day).includes("Not played yet") && names(night).includes("Not played yet"));
  // Whatever is picked, everything still offered leaves at least one game and takes at least one away.
  const walk = (all, on) => {
    for (const t of offers(all, on)) {
      const n = suits([...on, t]).length;
      assert.ok(n > 0 && n < suits(on).length, [...on, t].map((x) => x.name).join(" + "));
      walk(all, [...on, t]);
    }
  };
  walk(night, []);
  walk(day, []);
  for (const n of [1, 2, 5]) {
    const all = suits([HEADS.find((h) => h.id === `n${n}`)]);
    assert.ok(all.length && all.every((g) => g.min <= n && (g.max ?? Infinity) >= n), `${n}+`);
    walk(day, [HEADS.find((h) => h.id === `n${n}`)]);
  }
});

test("a surprise is something not played yet, then what was longest ago", () => {
  const list = GAMES.filter((g) => ["uno", "ludo", "mind"].includes(g.id));
  const at = (uno, ludo, mind) => ({ games: Object.fromEntries(Object.entries({ uno, ludo, mind }).filter(([, x]) => x).map(([k, x]) => [k, { n: 1, at: x }])) });
  assert.equal(surprise(list, at(5, 6, 0)).id, "mind");
  assert.notEqual(surprise(list, at(9, 2, 3)).id, "uno");
  assert.equal(surprise(list.slice(0, 1), at(5), list[0].id).id, list[0].id);
  assert.equal(surprise([], at(5)), undefined);
});

test("every game has a small picture for its box", () => {
  for (const g of GAMES) assert.ok(fs.statSync(path.join(root, `public/games/covers/${g.id}.webp`)).size < 25_000, g.id);
});
