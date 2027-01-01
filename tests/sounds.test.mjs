// Every game can be heard, and nothing it plays is wrong or too loud.
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { kit, seeded } from "./gameKit.mjs";
import { GAMES } from "../lib/games/catalog.ts";
import { order, rightColour, rightDial, rightDigit, rightWire, rightWord, steps, toward, WAYS } from "../lib/games/bombManual.ts";
import { CLOSE_PHOTOS } from "../lib/games/closePhotos.ts";
import { more, reached, tune } from "../components/games/notes.ts";
import { MUSIC } from "../components/games/music.ts";

const load = async (id) => [(await import(`../lib/games/${id}.ts`)).default, (await import(`../components/games/${id}/sounds.ts`)).default];
const names = (cues) => cues.map((c) => (typeof c === "string" ? c : c[0]));

test("notes: a tune is in key, and steps and growing lists are noticed", () => {
  const [a, b] = tune("s", 69, "0 . 12", 0.1);
  assert.deepEqual([a[1], b[1], b[5]].map(Math.round), [440, 880, 0]);
  assert.equal(b[5], 0.2);
  assert.equal(reached({ step: "a", n: 2 }, { step: "a", n: 1 }), "a");
  assert.equal(reached({ step: "a", n: 1 }, { step: "a", n: 1 }), null);
  assert.ok(more([1], []) && more({ a: 1 }, undefined) && !more([], []));
});

for (const { id, min } of GAMES) test(`${id}: has sounds of its own, for real moments of the game`, async () => {
  const [game, s] = await load(id), all = [s.join, s.start, ...(s.win ? [s.win] : []), ...Object.values(s.kit)];
  assert.ok(Object.keys(s.kit).length >= 3 || id === "tambola");
  for (const sound of all) {
    assert.ok(sound.length && sound.length <= 60, "a TV has to work each note out");
    for (const [w, from, to, length, loud, at = 0] of sound) assert.ok("stqwn".includes(w) && from > 20 && to > 20 && from < 9000 && to < 9000 && length > 0 && length <= 2.5 && loud > 0 && loud <= 0.6 && at >= 0 && at < 5, JSON.stringify([w, from, to, length, loud, at]));
  }
  // Nobody touches a phone: the clock alone takes the game along.
  const people = ["a", "b", "c", "d"].slice(0, Math.max(min, id === "mind" ? 2 : 4)), heard = new Set();
  const k = kit(game, people, { random: seeded(5), how: { level: "hard" } });
  // A sound that asks for something the TV is never sent would stay silent for ever.
  const had = new Set(), asked = new Set(), seen = (v) => { Object.keys(v).forEach((x) => had.add(x)); return new Proxy(v, { get: (o, x) => { if (typeof x === "string" && x !== "toJSON") asked.add(x); return o[x]; } }); };
  let was = seen(k.tv());
  for (let i = 0; i < 120 && !k.done && k.clock; i++) {
    k.ring();
    const v = seen(k.tv());
    for (const n of names(s.on(v, was, k.ctx.now()))) { assert.ok(s.kit[n], `${n} isn't in the kit`); heard.add(n); }
    assert.deepEqual(s.on(v, v, k.ctx.now()), [], "nothing happened, so nothing is heard");
    assert.ok(!s.tick || s.tick(v) >= 0);
    was = v;
  }
  assert.deepEqual([...asked].filter((x) => !had.has(x)), []);
  assert.ok(heard.size, "something is heard along the way");
});

// The people of these play well and badly by turns, until every sound has been heard.
const any = (list, r) => list[Math.floor(r() * list.length)];
const PLAY = {
  bomb: () => (k, r) => {
    const s = k.state, { manual: m, parts: p } = s, me = s.defuser, page = s.pages.find((x) => !s.solved.includes(x));
    if (s.step === "ready") return k.tap(me, "light");
    if (r() < 0.02) return k.ring();
    if (r() < 0.03 * (k.seed % 4)) return k.tap(me, page, page === "wires" ? s.cut.length : page === "pictures" ? order(m.pictures, p.pictures).at(-1) : "none");
    if (page === "maze") { const from = steps(m.maze, p.maze.goal); return k.tap(me, page, Object.keys(WAYS).find((w) => m.maze.open[s.at] & WAYS[w] && from[toward(m.maze.size, s.at, w)] < from[s.at])); }
    if (page === "button") return Array.from({ length: 10 }, () => { k.wait(1000); if (!s.solved.includes(page) && Math.ceil((s.seconds * 1000 - (k.ctx.now() - s.began)) / 1000) % 10 === rightDigit(m.button, p.button)) k.tap(me, page); });
    k.tap(me, page, { wires: () => rightWire(m.wires, p.wires, s.serial), pictures: () => order(m.pictures, p.pictures)[s.pressed.length], lamp: () => rightDial(m.lamp, p.lamp), words: () => rightWord(m.words, p.words), colours: () => rightColour(m.colours, p.colours, s.lit, s.mistakes) }[page]());
  },
  liar: () => (k, r) => { const s = k.state; if (s.step === "vote") { const id = s.order.find((x) => !(x in s.votes)); return k.tap(id, "vote", id === s.liar ? s.order.find((x) => x !== id) : s.liar); } if (s.step === "guess") return k.tap(s.liar, "guess", any(s.choices, r)); k.ring(); },
  sing: () => (k, r) => {
    const s = k.state, id = s.run?.id;
    if (s.step === "next") { if (r() < 0.1 || !s.queue.length) return k.ring(); k.tap(s.queue[0], "go"); return k.wait(2_500); }
    if (r() < 0.02) return k.tap(id, "stop");
    const wrong = r() < 0.2 ? 2 : 0;
    for (let i = 0; i < 6 && s.run?.id === id; i++) { k.wait(80); k.tap(id, "sing", { t: k.ctx.now(), m: 65 + s.course[Math.min(s.run.n, 7)] + wrong }); }
  },
  tambola: () => (k, r) => { const s = k.state; if (r() < 0.1) return k.tap("a", "claim", "full"); for (const id of k.players) for (const n of s.tickets[id].flat()) if (n) k.tap(id, "mark", n); if (r() < 0.3) return k.tap("b", "claim", "five"); k.ring(); },
  close: () => (k, r) => { const s = k.state; if (s.step === "look" && r() < 0.6) return k.tap(any(k.players, r), "guess", r() < 0.5 ? "nothing like it" : CLOSE_PHOTOS[s.photo].answers[0]); if (s.step === "look" && r() < 0.4) return k.tap(any(k.players, r), "skip"); k.ring(); },
  tower: () => (k, r) => { const s = k.state; if (s.step !== "build" || r() < 0.02) return k.ring(); k.wait(260 + Math.floor(r() * 2600)); k.tap(s.now.id, "drop"); },
  ludo: () => (k, r) => { const s = k.state, me = s.seats[s.turn].id; if (s.step === "roll") k.tap(me, "roll"); else if (s.step === "move") k.tap(me, "move", any(s.can, r)); else k.ring(); },
  mind: () => (k, r) => { const s = k.state; if (s.step === "pick") return k.tap(k.players.find((id) => !(id in s.secret)), "pick", 1 + Math.floor(r() * 90)); if (r() < 0.1) return k.ring(); const v = k.phone(s.turn); k.tap(s.turn, "guess", Math.floor((v.from + v.to) / 2)); },
  uno: () => (k, r) => {
    const s = k.state, me = s.turn;
    if (s.open && r() < 0.5) k.tap(k.players.find((id) => id !== s.open), "catch");
    else if (s.step === "colour") k.tap(me, "colour", any(["r", "y", "g", "b"], r));
    else if (r() < 0.05) k.ring();
    else { const v = k.phone(me); if (s.hands[me].length === 2 && r() < 0.5) k.tap(me, "uno"); else if (v.can.length) k.tap(me, "play", { card: any(v.can, r), colour: any(["r", "y", "g", "b"], r), turns: s.turns }); else k.tap(me, s.step === "drawn" ? "keep" : "draw"); }
  },
  six: () => (k, r) => { const s = k.state; if (s.step !== "ball") return k.ring(); if (r() < 0.15) return k.ring(); k.wait(Math.max(0, s.ball.t0 + s.ball.ms - k.ctx.now() + Math.round((r() - 0.5) * 520))); k.tap(s.now.id, "swing", { at: k.ctx.now(), dir: any([-1, 0, 1], r) }); if (s.step === "ball") k.ring(); },
  woods: () => (k, r) => { const s = k.state; if (s.step !== "hide" || r() < 0.2) return k.ring(); const id = any(k.players, r), v = k.phone(id); k.tap(id, "tap", any(v.open, r)); },
  antakshari: () => (k, r) => { const s = k.state; if (s.step === "sing") return k.tap(any(k.players, r), "sing"); if (s.step === "judge") return k.tap(any(k.players, r), "vote", r() < 0.6 ? "yes" : "no"); k.ring(); },
  mime: () => (k, r) => { const v = k.tv(); if (v.step !== "play") return k.ring(); for (const id of k.players) { const p = k.phone(id); if (r() < 0.1) return k.ring(); k.tap(id, any(["got", "skip", "slip"], r), { n: p.n, who: any(k.players.filter((x) => x !== id), r) }); } },
  plead: () => (k, r) => { const s = k.state, up = s.order[s.turn]; if (s.step === "vote" && r() < 0.9) { return k.tap(k.players.find((x) => x !== up && !(x in s.votes)), "vote", [1, 3, 5][k.seed % 3]); } k.ring(); },
  who: () => (k, r) => { const s = k.state, v = k.tv(); if (v.step !== "ask" || r() < 0.1) return k.ring(); const id = any(k.players.filter((x) => x !== v.asker), r); k.tap(id, r() < 0.15 ? "found" : "answer", { q: s.q, a: any(["yes", "no", "sort"], r) }); },
  blank: () => (k, r) => { const s = k.state; if (r() < 0.1) return k.ring(); const id = any(k.players, r), v = k.phone(id); if (v.step === "play" && v.hand?.length && !v.played) k.tap(id, "play", v.hand[0]); else if (v.step === "vote" && v.options) k.tap(id, "vote", v.options.findIndex((o) => !o.mine)); else k.ring(); },
};
for (const id of Object.keys(PLAY)) test(`${id}: every sound it has is heard in play`, async () => {
  const [game, s] = await load(id), play = PLAY[id](), missing = new Set(Object.keys(s.kit)), min = GAMES.find((g) => g.id === id).min;
  for (let seed = 1; seed <= 60 && missing.size; seed++) {
    const r = seeded(seed * 7919), k = kit(game, ["a", "b", "c", "d"].slice(0, id === "mind" ? 2 : Math.max(min, 4)), { random: r, how: { level: "hard" } });
    k.seed = seed;
    let was = k.tv();
    for (let i = 0; i < 400 && !k.done; i++) { play(k, r); const v = k.tv(); for (const n of names(s.on(v, was, k.ctx.now()))) missing.delete(n); was = v; }
  }
  assert.deepEqual([...missing], []);
});

test("every game has a tune of its own, small and credited", () => {
  const credits = fs.readFileSync("public/games/CREDITS.txt", "utf8");
  assert.deepEqual(Object.keys(MUSIC).sort(), GAMES.map((g) => g.id).sort());
  assert.equal(new Set(Object.values(MUSIC)).size, GAMES.length);
  for (const [id, title] of Object.entries(MUSIC)) {
    const { size } = fs.statSync(`public/games/music/${id}.m4a`);
    assert.ok(size > 100_000 && size < 2_200_000, `${id}: ${size}`);
    assert.ok(credits.includes(`"${title}"`), title);
  }
});
