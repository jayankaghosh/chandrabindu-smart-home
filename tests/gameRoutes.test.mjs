// A guest's phone reaches the games and nothing else, and only from the home Wi-Fi.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { safeNext } from "../components/pages.ts";
import { GAMES, findGames } from "../lib/games/catalog.ts";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "app/api/games");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("every games route asks who it is before anything else", () => {
  const routes = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith("route.ts"));
  assert.equal(routes.length, 7);
  const guest = { "act/route.ts": 1, "join/route.ts": 1 };
  for (const f of routes) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    const handlers = src.match(/export async function (GET|POST|PUT|DELETE)/g) ?? [];
    const checked = src.match(/export async function \w+\([^)]*\) \{\n(  const host = [^\n]+\n)?  const denied = [^\n]*(guard\(\)|homeOnly\(req\))[^\n]*\n  if \(denied\) return denied;/g) ?? [];
    assert.ok(handlers.length && checked.length === handlers.length, f);
    if (guest[f]) assert.match(src, /const denied = homeOnly\(req\)/);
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
  assert.deepEqual(ids("zzz"), []);
  assert.equal(ids("").length, GAMES.length);
});
