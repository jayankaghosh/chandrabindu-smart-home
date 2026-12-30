// A guest's phone reaches the games and nothing else, and only from the home Wi-Fi.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { safeNext } from "../components/pages.ts";
import { ASKS, GAMES, findGames, picked, suits } from "../lib/games/catalog.ts";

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

test("the filters go together, and every answer has a game", () => {
  const ids = (w) => suits(w).map((g) => g.id);
  assert.equal(ids({}).length, GAMES.length);
  assert.deepEqual(ids({ many: "1", mood: "think" }), ["number"]);
  assert.ok(ids({ many: "2" }).includes("mind") && !ids({ many: "3" }).includes("mind"));
  assert.ok(!ids({ many: "7" }).includes("draw") && ids({ many: "11" }).includes("tambola"));
  assert.deepEqual(picked({ place: "feet", many: "3" }).map((p) => p.name), ["3 or 4", "On your feet"]);
  for (const a of ASKS) for (const p of a.picks) assert.ok(ids({ [a.key]: p.id }).length, p.name);
});

test("every game has a small picture for its box", () => {
  for (const g of GAMES) assert.ok(fs.statSync(path.join(root, `public/games/covers/${g.id}.webp`)).size < 25_000, g.id);
});
