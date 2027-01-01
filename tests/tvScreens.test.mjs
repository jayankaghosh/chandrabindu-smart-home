// Game Nights on the TV apps: the hub draws every page itself (lib/tvScreens), so every game has to come out as a scene.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { bundle, sheet } from "../scripts/tv-screens/build.mjs";
import { GAMES } from "../lib/games/catalog.ts";
import { Room } from "../lib/games/room.ts";

const root = path.resolve(import.meta.dirname, "..");
// Inside the project, so that what isn't packed in (sharp) is found.
fs.mkdirSync(path.join(root, ".next"), { recursive: true });
const out = fs.mkdtempSync(path.join(root, ".next/tv-test-"));
test.after(() => fs.rmSync(out, { recursive: true, force: true }));
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const PHOTO = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64")}`;

/** A page of plain things, drawn the way a TV's is. */
let kit;
async function drawn(css, html) {
  if (!kit) {
    const entry = path.join(out, "kit.ts");
    fs.writeFileSync(entry, `export { mount } from "@/lib/tvScreens/tree"; export { page } from "@/lib/tvScreens/layout"; export { draw } from "@/lib/tvScreens/scene"; export { addSheet } from "@/lib/tvScreens/css"; export { createElement } from "react";`);
    await bundle(entry, path.join(out, "kit"));
    kit = await import(path.join(out, "kit/worker.mjs"));
  }
  kit.addSheet(sheet(css));
  const h = ([tag, cls, ...kids]) => kit.createElement(tag, { className: cls, key: cls }, ...kids.map((k) => (Array.isArray(k) ? h(k) : k)));
  let ready;
  const { tree, draw } = kit.mount({ onChange: () => ready?.() });
  await new Promise((r) => { ready = r; draw(h(html)); });
  kit.page(tree.root, 1280, 720);
  return { ...kit.draw(tree.root, 0, "/made/"), root: tree.root };
}
const boxOf = (e, cls) => (e.classes?.has(cls) ? e.box : (e.kids ?? []).map((k) => boxOf(k, cls)).find(Boolean));

test("a row shares its room, and its end sits at the end", async () => {
  const { root: r } = await drawn(".t1{display:flex;gap:20px;padding:10px;width:500px;box-sizing:border-box}.t1a{flex:1;height:40px}.t1b{width:100px;height:60px}", ["div", "t1", ["div", "t1a"], ["div", "t1b"]]);
  const a = boxOf(r, "t1a"), b = boxOf(r, "t1b");
  assert.deepEqual([a.x, a.w], [10, 360]);
  assert.deepEqual([b.x, b.w], [390, 100]);
  assert.equal(boxOf(r, "t1").h, 80);
});

test("an edge measured in letters is drawn", async () => {
  const { made } = await drawn(".t2{position:absolute;left:0;top:0;width:200px;height:50px;font-size:40px;border:0.075em dashed #ffd400}", ["div", "t2"]);
  assert.ok([...made.values()].some((a) => a.svg.includes("stroke-dasharray") && a.svg.includes('stroke-width="3"')));
});

test("words keep their own colour and place", async () => {
  const { nodes } = await drawn(".t3{position:absolute;left:100px;top:50px;font:400 30px Nunito;color:#ff0000}", ["div", "t3", "Hello there"]);
  const w = Object.values(nodes).find((n) => n.k === "text");
  assert.equal(w.s, "Hello there");
  assert.equal(w.c, "#ff0000");
  assert.equal(w.z, 30);
});

// The Fire TV doesn't move a thing that has no size: a tower stood in the corner of the screen instead of in its place.
test("what is moved has a size, even when it only holds other things", async () => {
  const { nodes } = await drawn(".t4{position:absolute;left:0;top:0;transform:translate(330px,465px)}.t5{position:absolute;left:10px;top:0;width:50px;height:20px;background:#f00}", ["div", "t4", ["div", "t5"]]);
  const g = Object.values(nodes).find((n) => n.m);
  assert.deepEqual([...g.m.slice(0, 2), g.w, g.h], [330, 465, 1, 1]);
});

test("every game comes out as a scene, in its lobby and once it has started", { timeout: 120_000, concurrency: 6 }, async (t) => {
  await bundle("lib/tvScreens/worker.ts", path.join(out, "all"));
  const letters = new Set(Object.values(JSON.parse(fs.readFileSync(path.join(root, "public/games/fonts/tv/tv.json"), "utf8"))).flatMap(Object.values));
  const one = (g) => t.test(g.id, async () => {
    const room = new Room({ load: async (id) => (await import(`../lib/games/${id}.ts`)).default, lights: { use() {}, blink() {} }, plays: { get: () => ({ people: 0, games: {} }), add() {} } });
    const w = new Worker(path.join(out, "all/worker.mjs"), { workerData: { keep: {}, fonts: null, houseName: "Home" }, stderr: true });
    let wrong = "", nodes = {}, spots = [], off, tune;
    const made = new Set();
    w.stderr.on("data", (d) => (wrong += d));
    w.on("error", (e) => (wrong += e.stack));
    w.on("message", async (m) => {
      if ("made" in m) made.add(m.made);
      else if ("listen" in m) { off?.(); off = m.listen ? room.attach({ host: true }, (json) => w.postMessage({ event: json })) : null; }
      else if ("ask" in m) { const bad = m.path === "host" ? await room.host(m.body) : null; w.postMessage({ answer: m.ask, ok: !bad && m.path !== "qr", body: bad ? { error: bad } : { rooms: [] } }); }
      else if ("scene" in m) {
        if (m.scene.all) { nodes = {}; tune = undefined; }
        if (m.scene.music !== undefined) tune = m.scene.music;
        Object.assign(nodes, m.scene.set);
        for (const id of m.scene.del ?? []) delete nodes[id];
        if (m.scene.focus) spots = m.scene.focus.spots;
        scenes++;
      }
    });
    let scenes = 0;
    const look = async (where) => {
      // Until something new was drawn, and then nothing more for a moment.
      const from = scenes;
      for (let i = 0; i < 200 && !wrong && (scenes === from || !spots.length || !Object.values(nodes).some((n) => n.k === "text")); i++) await rest(50);
      for (let seen = -1, i = 0; i < 6 && seen !== scenes; i++) { seen = scenes; await rest(150); }
      assert.equal(wrong, "", `${g.id}, ${where}`);
      const all = Object.values(nodes);
      assert.ok(nodes.top?.kids.length, `${g.id}, ${where}: nothing to draw`);
      assert.ok(all.some((n) => n.k === "text"), `${g.id}, ${where}: no words`);
      assert.ok(spots.length, `${g.id}, ${where}: nothing to press`);
      for (const n of all) {
        assert.ok([n.x, n.y, n.w, n.h].every(Number.isFinite), `${g.id}, ${where}: ${JSON.stringify(n)}`);
        if (n.m || n.t) assert.ok(n.w >= 1 && n.h >= 1, `${g.id}, ${where}: moved without a size ${JSON.stringify(n)}`);
        if (n.k === "g") for (const k of n.kids) assert.ok(k in nodes, `${g.id}, ${where}: ${k} is missing`);
        if (n.k === "img" && n.src.startsWith("/api/games/made/")) assert.ok(made.has(n.src.slice(16)), `${g.id}, ${where}: ${n.src} was never made`);
        if (n.k === "text") assert.ok(letters.has(n.f), `${g.id}, ${where}: the TV apps don't have ${n.f}. Run scripts/tv-screens/fonts.py`);
      }
    };
    try {
      await look("shelf");
      assert.equal(await room.host({ do: "pick", game: g.id }), null);
      for (let i = 0; i < Math.max(g.min, 2); i++) room.join({ name: ["Riya", "Arjun", "Dida", "Kabir", "Mira"][i], photo: PHOTO, code: room.code });
      await look("lobby");
      assert.equal(await room.host({ do: "start" }), null);
      await look("play");
      const was = tune;
      w.postMessage({ again: 1 });
      await look("back after the line dropped");
      assert.ok(was, `${g.id}: no tune`);
      assert.deepEqual(tune, was);
    } finally { off?.(); await w.terminate(); await room.host({ do: "leave" }); }
  });
  await Promise.all(GAMES.map(one));
});

// Every new note made the Fire TV build 25 moving things anew, twelve times a second: it stood still most of the time.
test("while somebody sings, an app that can follow a lead is sent only the lead", { timeout: 60_000 }, async () => {
  const dir = path.join(out, "sing");
  await bundle("lib/tvScreens/worker.ts", dir);
  const play = async (leads) => {
    const room = new Room({ load: async (id) => (await import(`../lib/games/${id}.ts`)).default, lights: { use() {}, blink() {} }, plays: { get: () => ({ people: 0, games: {} }), add() {} } });
    const w = new Worker(path.join(dir, "worker.mjs"), { workerData: { keep: {}, fonts: null, leads, houseName: "Home" } }), sets = [];
    let off, nodes = {};
    w.on("message", async (m) => {
      if ("listen" in m) { off?.(); off = m.listen ? room.attach({ host: true }, (json) => w.postMessage({ event: json })) : null; } else if ("ask" in m) w.postMessage({ answer: m.ask, ok: false, body: {} });
      else if ("scene" in m) { if (m.scene.all) nodes = {}; Object.assign(nodes, m.scene.set); for (const id of m.scene.del ?? []) delete nodes[id]; sets.push(Object.values(m.scene.set ?? {})); }
    });
    try {
      await room.host({ do: "pick", game: "sing" });
      const id = room.idOf(room.join({ name: "Riya", photo: PHOTO, code: room.code }).token), me = room.attach({ player: id }, () => {});
      await rest(800);
      await room.host({ do: "start" });
      await rest(200);
      room.act(id, { type: "go" });
      await rest(2_800);
      sets.length = 0;
      for (let i = 0; i < 24; i++) { room.act(id, { type: "sing", data: { t: Date.now(), m: 65 } }); await rest(85); }
      me?.();
      return { sets, nodes };
    } finally { off?.(); await w.terminate(); await room.host({ do: "leave" }); }
  };
  const [led, told] = await Promise.all([play(true), play(false)]);
  const moved = (l) => l.sets.reduce((n, s) => n + s.filter((x) => x.t && x.k === "g").length, 0) / l.sets.length;
  assert.ok(moved(told) > 10, `${moved(told)}`);
  assert.equal(moved(led), 0);
  assert.ok(led.nodes["~sing-x"].v.at(-1) > -900, "the ball flew");
  const ways = led.sets.reduce((n, s) => n + s.filter((x) => x.way).length, 0);
  assert.ok(ways < 12, `${ways} sent again`);
  // The very place a track gives: both apps see the same street.
  const x = 0, near = Object.values(led.nodes).filter((n) => n.way?.by === "~sing-x" && n.way.at[0] <= x && n.way.at.at(-1) >= x);
  assert.ok(near.length > 15, `${near.length}`);
  for (const n of near) for (const t of n.way.at.slice(1)) assert.ok(t > n.way.at[n.way.at.indexOf(t) - 1]);
});
