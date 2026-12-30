// The room every game is played in: joining, coming back, secrets, clocks, pausing, leaving.
import test from "node:test";
import assert from "node:assert/strict";
import { fresh, levelOf } from "../lib/games/engine.ts";
import { Room } from "../lib/games/room.ts";

const PHOTO = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64")}`;

/** A game with one of everything: a secret per player, a clock, a score that carries on. */
const toy = {
  start: (ctx, last) => {
    ctx.after(10_000, "end");
    return { taps: {}, rounds: (last?.rounds ?? 0) + 1, gone: [], over: false };
  },
  act: (s, a, ctx) => {
    if (a.by === "player" && a.type === "tap") s.taps[a.id] = (s.taps[a.id] ?? 0) + 1;
    if (a.by === "player" && a.type === "crash") throw new Error("bug");
    if (a.by === "gone") s.gone.push(a.id);
    if (a.by === "clock") { s.over = true; ctx.finish(); }
  },
  tv: (s, ctx) => ({ rounds: s.rounds, over: s.over, gone: s.gone.length, total: Object.values(s.taps).reduce((a, b) => a + b, 0), names: ctx.players.map(ctx.name) }),
  phone: (s, id) => ({ secret: `for ${id}`, taps: s.taps[id] ?? 0 }),
};

async function rig(t, { names = ["Riya", "Arjun", "Dida"], start = true } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const loaded = [];
  const lights = { used: [], use(b) { this.used.push(b); }, blink() {} };
  const plays = { list: [], get() { return { people: this.list.at(-1)?.[1], games: {} }; }, add(...x) { this.list.push(x); } };
  const room = new Room({ load: async (id) => { loaded.push(id); return toy; }, lights, plays });
  const seen = {};
  const watch = (key, as) => room.attach(as, (json) => (seen[key] ??= []).push(JSON.parse(json)));
  const offHost = watch("tv", { host: true });
  await room.host({ do: "pick", game: "liar" });
  const code = room.code;
  const tokens = names.map((name) => room.join({ name, photo: PHOTO, code }).token);
  const ids = tokens.map((k) => room.idOf(k));
  ids.forEach((id, i) => watch(names[i], { player: id }));
  const go = async (ms = 40) => { t.mock.timers.tick(ms); await new Promise((r) => setImmediate(r)); t.mock.timers.tick(40); };
  const last = (k) => seen[k].at(-1);
  if (start) assert.equal(await room.host({ do: "start" }), null);
  await go();
  return { room, code, seen, last, watch, tokens, ids, go, loaded, lights, plays, offHost };
}

test("a game's code is asked for when it starts, not when it is picked", async (t) => {
  const { room, loaded } = await rig(t, { start: false });
  assert.deepEqual(loaded, []);
  await room.host({ do: "start" });
  assert.deepEqual(loaded, ["liar"]);
});

test("what was played, and by how many, is kept and told to the shelf only", async (t) => {
  const { room, plays, seen, last, go } = await rig(t);
  assert.deepEqual(plays.list, [["liar", 3]]);
  assert.ok(!("plays" in last("tv")) && !JSON.stringify(seen.Riya).includes("plays"));
  await room.host({ do: "quit" });
  await go();
  assert.equal(last("tv").plays.people, 3);
});

test("each phone gets its own secret and nobody else's, and the TV gets none", async (t) => {
  const { seen, ids } = await rig(t);
  for (const [i, name] of ["Riya", "Arjun", "Dida"].entries()) {
    const all = JSON.stringify(seen[name]);
    assert.ok(all.includes(`for ${ids[i]}`));
    for (const other of ids) if (other !== ids[i]) assert.ok(!all.includes(`for ${other}`));
  }
  assert.ok(!JSON.stringify(seen.tv).includes("secret"));
});

test("no screen is ever told a player's key", async (t) => {
  const { seen, tokens } = await rig(t);
  for (const k of tokens) assert.ok(!JSON.stringify(seen).includes(k));
});

test("a change reaches only the screens it changes", async (t) => {
  const { room, seen, ids, go } = await rig(t);
  const before = { ...Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.length])) };
  for (let i = 0; i < 5; i++) room.act(ids[0], { type: "tap" });
  await go();
  assert.equal(seen.Riya.length, before.Riya + 1, "five taps in a moment are one message");
  assert.equal(seen.Riya.at(-1).view.taps, 5);
  assert.equal(seen.Arjun.length, before.Arjun);
});

test("a phone that slept comes back to the same place with its key", async (t) => {
  const { room, tokens, ids, last, watch, go } = await rig(t);
  room.act(ids[1], { type: "tap" });
  assert.equal(room.idOf(tokens[1]), ids[1]);
  watch("again", { player: ids[1] });
  await go();
  assert.equal(last("again").view.taps, 1);
  assert.equal(room.join({ name: "Arjun", photo: PHOTO }, tokens[1]).token, tokens[1]);
  assert.equal(last("tv").players.length, 3);
  assert.equal(room.idOf("made-up"), undefined);
});

test("too few can't start", async (t) => {
  const { room } = await rig(t, { names: ["Riya", "Arjun"], start: false });
  assert.match(await room.host({ do: "start" }), /3/);
});

test("someone who joins during a game waits, and is in the next round", async (t) => {
  const { room, last, watch, go } = await rig(t);
  const { token } = room.join({ name: "Kabir", code: room.code });
  watch("Kabir", { player: room.idOf(token) });
  await go();
  assert.equal(last("Kabir").playing, false);
  assert.equal(last("Kabir").view, null);
  room.act(room.idOf(token), { type: "tap" });
  await go(10_000);
  assert.equal(last("tv").view.total, 0, "a watcher's taps don't count");
  assert.equal(last("tv").finished, true);
  await room.host({ do: "start" });
  await go();
  assert.equal(last("Kabir").playing, true);
  assert.equal(last("tv").view.rounds, 2, "the last game's scores carry on");
});

test("a full game: the next one sits out until the host swaps someone", async (t) => {
  const names = Array.from({ length: 11 }, (_, i) => `P${i}`);
  const { room, last, ids, go } = await rig(t, { names: names.slice(0, 10), start: false });
  room.join({ name: "P10", code: room.code });
  await go();
  assert.deepEqual(last("tv").players.filter((p) => p.out).map((p) => p.name), ["P10"]);
  await room.host({ do: "sit", id: ids[0] });
  await room.host({ do: "sit", id: last("tv").players.at(-1).id });
  assert.equal(await room.host({ do: "start" }), null);
  await go();
  assert.equal(last("P0").playing, false);
});

test("pausing stops the clock and the taps, and the clock goes on from where it was", async (t) => {
  const { room, last, ids, go } = await rig(t);
  await go(4000);
  await room.host({ do: "pause" });
  await go();
  assert.equal(last("Riya").paused, true);
  room.act(ids[0], { type: "tap" });
  await go(60_000);
  assert.equal(last("tv").view.over, false);
  assert.equal(last("tv").view.total, 0);
  await room.host({ do: "resume" });
  await go();
  assert.ok(last("tv").endsAt - Date.now() > 5000);
  await go(6000);
  assert.equal(last("tv").view.over, true);
});

test("stopping a game lets every phone out, deletes the selfies and kills the clock", async (t) => {
  const { room, last, ids, tokens, go, lights } = await rig(t);
  await room.host({ do: "quit" });
  await go(20_000);
  assert.equal(last("tv").phase, "shelf");
  assert.deepEqual(last("tv").players, []);
  for (const name of ["Riya", "Arjun", "Dida"]) {
    assert.equal(last(name).me, null);
    assert.equal(last(name).view, null);
  }
  assert.equal(room.idOf(tokens[0]), undefined);
  assert.equal(room.photo(ids[0]), undefined);
  assert.deepEqual(lights.used.at(-1), null, "the lights are given back");
});

test("the next game needs its own code; the old one no longer lets anyone in", async (t) => {
  const { room, code, tokens, watch, last, go } = await rig(t);
  await room.host({ do: "quit" });
  assert.equal(room.code, null);
  assert.ok(room.join({ name: "Riya", code }, tokens[0]).error, "nothing to join yet");
  await room.host({ do: "pick", game: "liar" });
  assert.notEqual(room.code, code);
  assert.ok(room.join({ name: "Riya", code }, tokens[0]).error, "the old code");
  assert.ok(room.join({ name: "Riya" }, tokens[0]).error, "no code");
  watch("old", { player: null, code });
  watch("new", { player: null, code: room.code });
  await go();
  assert.equal(last("old").codeOk, false);
  assert.equal(last("new").codeOk, true);
  assert.ok(!JSON.stringify([last("old"), last("new")]).includes(room.code), "a phone is never told the code");
  assert.ok(room.join({ name: "Riya", code: room.code }).token);
});

test("the same game again needs no new scan, and more people can be let in between rounds", async (t) => {
  const { room, code, last, go } = await rig(t);
  await go(10_000);
  await room.host({ do: "lobby" });
  await go();
  assert.equal(last("tv").phase, "lobby");
  assert.equal(last("Riya").phase, "lobby");
  assert.equal(room.code, code);
  room.join({ name: "Kabir", code });
  await room.host({ do: "start" });
  await go();
  assert.equal(last("tv").view.rounds, 2, "scores carry on");
  assert.equal(last("tv").view.names.length, 4);
});

test("the TV goes off: the game waits for it, and lets everyone out if it stays away", async (t) => {
  const { room, last, watch, offHost, ids, go } = await rig(t);
  offHost();
  await go(3000);
  assert.equal(last("Riya").away, false, "a reload isn't worth a message");
  await go(6000);
  assert.equal(last("Riya").away, true);
  assert.equal(last("Riya").paused, true);
  const off = watch("tv2", { host: true });
  await go();
  assert.equal(last("Riya").away, false);
  assert.equal(last("tv2").paused, true, "the TV asks whether to go on");
  await room.host({ do: "resume" });
  off();
  await go(10_000);
  await go(20_000);
  assert.equal(last("Riya").me, null);
  assert.equal(room.photo(ids[0]), undefined);
  assert.equal(room.code, null);
});

test("a TV that vanishes without closing its page: everyone is let out within a minute", async (t) => {
  const { room, last, go } = await rig(t);
  await room.host({ do: "here" });
  await go(20_000);
  await room.host({ do: "here" });
  await go(20_000);
  assert.equal(last("Riya").away, false, "it answers, so the game is on");
  await go(5_000);
  await go();
  assert.equal(last("Riya").away, true);
  await go(20_000);
  assert.equal(last("Riya").me, null);
  assert.equal(room.code, null);
});

test("a TV that answers again in time keeps its game", async (t) => {
  const { room, last, go } = await rig(t);
  await room.host({ do: "here" });
  await go(25_000);
  await go();
  assert.equal(last("Riya").away, true);
  await room.host({ do: "here" });
  await go(20_000);
  assert.equal(last("Riya").away, false);
  assert.notEqual(last("Riya").me, null);
});

test("leaving mid-game tells the game, and the phone is out", async (t) => {
  const { room, last, ids, tokens, go } = await rig(t, { names: ["Riya", "Arjun", "Dida", "Kabir"] });
  assert.equal(last("Riya").endsIt, false);
  room.leave(ids[2]);
  await go();
  assert.equal(last("tv").view.gone, 1);
  assert.deepEqual(last("tv").view.names, ["Riya", "Arjun", "Kabir"]);
  assert.equal(last("tv").short, null);
  assert.equal(last("Riya").endsIt, true);
  assert.equal(last("Dida").me, null);
  assert.equal(room.idOf(tokens[2]), undefined);
});

test("leaving with too few left ends the game for everyone, who can go again once someone joins", async (t) => {
  const { room, code, last, ids, go } = await rig(t);
  await room.host({ do: "pause" });
  room.leave(ids[2]);
  await go();
  for (const k of ["tv", "Riya", "Arjun"]) {
    assert.equal(last(k).short, "Dida");
    assert.equal(last(k).finished, true);
    assert.equal(last(k).paused, false);
    assert.equal(last(k).view, null);
  }
  assert.notEqual(last("Riya").me, null);
  await go(10_000);
  assert.equal(last("tv").short, "Dida", "the game's clock is stopped");
  await room.host({ do: "lobby" });
  await go();
  assert.equal(last("Riya").short, null);
  assert.ok(room.join({ name: "Kabir", code }).token);
  assert.equal(await room.host({ do: "start" }), null);
  await go();
  assert.equal(last("tv").short, null);
  assert.equal(last("tv").view.names.length, 3);
});

test("a round that breaks goes back to the lobby with everyone still in", async (t) => {
  t.mock.method(console, "error", () => {});
  const { room, last, ids, go } = await rig(t);
  room.act(ids[0], { type: "crash" });
  await go();
  assert.equal(last("tv").phase, "lobby");
  assert.ok(last("tv").oops);
  assert.equal(last("tv").players.length, 3);
});

test("names and selfies are checked", async (t) => {
  const { room, ids, code } = await rig(t, { start: false });
  assert.deepEqual(room.join({ name: "  ", code }), { error: "What should we call you?" });
  assert.equal(room.join({ name: "Riya", code }).error, "Someone here is already called Riya");
  assert.ok(room.join({ name: "Svg", photo: `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`, code }).error);
  assert.ok(room.join({ name: "Big", photo: PHOTO + "A".repeat(400_000), code }).error);
  assert.equal(room.photo(ids[0]).type, "image/jpeg");
  assert.equal(room.join({ name: "x".repeat(80), code }).token.length, 32);
});

/** A game that takes latecomers and photos, tells the time it lost to a pause, and feeds a growing list. */
async function late(t, how) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const lights = { use() {}, blink() {} };
  const game = {
    start: (ctx, last, how) => ({ how: how ?? last?.how, log: [], list: [], turn: 1, photos: [] }),
    act: (s, a, ctx) => {
      if (a.by === "come") s.log.push(`come ${ctx.name(a.id)}`);
      if (a.by === "back") s.log.push(`back ${a.ms}`);
      if (a.by !== "player") return;
      if (a.type === "add") s.list.push(...a.data);
      if (a.type === "new") { s.turn++; s.list = []; }
      if (a.type === "snap") s.photos.push(a.data.photo);
      if (a.type === "bin") ctx.drop(s.photos[0]);
      if (a.type === "end") ctx.finish();
    },
    tv: (s) => ({ how: s.how, log: s.log, photos: s.photos }),
    phone: () => ({}),
    feed: (s, id) => (id === null ? { id: `t${s.turn}`, items: s.list } : null),
  };
  const room = new Room({ load: async () => game, lights });
  const seen = [];
  room.attach({ host: true }, (json) => seen.push(JSON.parse(json)));
  const go = async () => { t.mock.timers.tick(40); await new Promise((r) => setImmediate(r)); t.mock.timers.tick(40); };
  const join = (name) => room.idOf(room.join({ name, photo: PHOTO, code: room.code }).token);
  return { room, seen, go, join, last: () => seen.at(-1) };
}

test("a game that takes latecomers hears of them, others keep them for the next game", async (t) => {
  const { room, go, join, last } = await late(t);
  await room.host({ do: "pick", game: "tower" });
  join("Riya");
  await room.host({ do: "start", how: { turns: 3 } });
  join("Arjun");
  await go();
  assert.deepEqual(last().view.log, ["come Arjun"]);
  assert.deepEqual(last().view.how, { turns: 3 });
});

test("a pause tells the game how long it was", async (t) => {
  const { room, go, join, last } = await late(t);
  await room.host({ do: "pick", game: "tower" });
  join("Riya");
  await room.host({ do: "start" });
  await room.host({ do: "pause" });
  t.mock.timers.tick(5000);
  await room.host({ do: "resume" });
  await go();
  assert.deepEqual(last().view.log, ["back 5000"]);
});

test("a photo in a tap is kept by the room, named to the game, and gone with it", async (t) => {
  const { room, go, join, last } = await late(t);
  await room.host({ do: "pick", game: "photo" });
  const ids = ["Riya", "Arjun", "Dida"].map(join);
  await room.host({ do: "start" });
  room.act(ids[0], { type: "snap", data: { photo: PHOTO } });
  room.act(ids[1], { type: "snap", data: { photo: "data:text/html;base64,PGI+" } });
  room.act(ids[1], { type: "snap", data: { photo: PHOTO } });
  await go();
  const [a, b] = last().view.photos;
  assert.equal(last().view.photos.length, 2);
  assert.ok(room.photo(a).bytes.length && !JSON.stringify(last()).includes("base64"));
  room.act(ids[0], { type: "bin" });
  assert.equal(room.photo(a), undefined);
  await room.host({ do: "quit" });
  assert.equal(room.photo(b), undefined);
});

test("a growing list is sent in pieces, whole to a screen that comes back, and starts again with a new name", async (t) => {
  const { room, seen, go, join, last } = await late(t);
  await room.host({ do: "pick", game: "draw" });
  const [riya] = ["Riya", "Arjun"].map(join);
  await room.host({ do: "start" });
  await go();
  room.act(riya, { type: "add", data: [1, 2] });
  await go();
  assert.deepEqual(last().feed, { id: "t1", from: 0, items: [1, 2] });
  room.act(riya, { type: "add", data: [3] });
  await go();
  assert.deepEqual(last().feed, { id: "t1", from: 2, items: [3] });
  const n = seen.length;
  room.act(riya, { type: "add", data: [] });
  await go();
  assert.equal(seen.length, n);
  const other = [];
  room.attach({ host: true }, (json) => other.push(JSON.parse(json)));
  await go();
  assert.deepEqual(other.at(-1).feed.items, [1, 2, 3]);
  room.act(riya, { type: "new" });
  room.act(riya, { type: "add", data: [9] });
  await go();
  assert.deepEqual(last().feed, { id: "t2", from: 0, items: [9] });
});

test("what the house has had doesn't come back until everything has been seen, longest ago first", () => {
  const all = ["a", "b", "c", "d", "e"];
  let used = [];
  const ctx = { used: () => used, use: (l) => { used = l; }, shuffle: (l) => [...l].reverse() };
  const first = fresh(ctx, all, 3, (x) => x), second = fresh(ctx, all, 2, (x) => x);
  assert.deepEqual([...first, ...second].sort(), all);
  assert.deepEqual(fresh(ctx, all, 2, (x) => x), first.slice(0, 2));
  assert.equal(new Set(used).size, 5);
  assert.equal(used.length, 5);
});

test("what the house has had is still known on another evening", async () => {
  const disk = {}, got = [];
  const used = { get: (id) => disk[id] ?? null, set: (id, l) => { disk[id] = l; } };
  const game = { ...toy, start: (ctx) => { got.push(ctx.used()); ctx.use(["word"]); return { taps: {}, rounds: 1, gone: [], over: false }; } };
  for (let night = 0; night < 2; night++) {
    const room = new Room({ load: async () => game, lights: { use() {}, blink() {} }, used });
    const off = room.attach({ host: true }, () => {});
    await room.host({ do: "pick", game: "tower" });
    assert.ok(room.join({ name: "Riya", code: room.code }).token);
    assert.equal(await room.host({ do: "start" }), null);
    await room.host({ do: "quit" });
    off();
  }
  assert.deepEqual(got, [[], ["word"]]);
});

test("how hard a game is stays as it was when played again, and is tricky unless asked", () => {
  assert.equal(levelOf(undefined), "hard");
  assert.equal(levelOf({ level: "easy" }), "easy");
  assert.equal(levelOf(undefined, { level: "easy" }), "easy");
  assert.equal(levelOf({ level: "silly" }, { level: "easy" }), "easy");
});

test("an 18+ game waits for everyone to say they are old enough, and shows nobody else anything", async (t) => {
  const { room, go, last, ids, code } = await rig(t, { start: false });
  await room.host({ do: "adult", on: true });
  await go();
  assert.ok(last("tv").adult && last("Riya").adult && last("Riya").asks && last("tv").players.every((p) => p.asked));
  assert.match(await room.host({ do: "start" }), /Riya, Arjun, Dida still have to say/);
  ids.slice(0, 2).forEach((id) => room.act(id, { type: "grown" }));
  assert.match(await room.host({ do: "start" }), /^Dida still has to say/);
  await room.host({ do: "sit", id: ids[2] });
  await room.host({ do: "quit" });
  await go();
  assert.ok(!last("tv").adult, "the next game starts out for everyone");
  assert.equal(room.codeOk?.(code), false);
});
test("the game is told what the room knows about 18+, not what the start button says", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const told = [], game = { ...toy, start: (ctx, l, how) => { told.push(how); return toy.start(ctx, l); } };
  const room = new Room({ load: async () => game, lights: { use() {}, blink() {} } }), seen = [];
  await room.host({ do: "pick", game: "liar" });
  const ids = ["Riya", "Arjun", "Dida"].map((name) => room.idOf(room.join({ name, code: room.code }).token));
  room.attach({ player: ids[0] }, (j) => seen.push(JSON.parse(j)));
  assert.equal(await room.host({ do: "start", how: { level: "easy", adult: true } }), null);
  assert.deepEqual(told[0], { level: "easy", adult: false });
  await room.host({ do: "adult", on: true });
  t.mock.timers.tick(40);
  assert.ok(!seen.at(-1).adult && seen.at(-1).view, "not in the middle of a game");
  t.mock.timers.tick(10_000);
  await room.host({ do: "lobby" });
  await room.host({ do: "adult", on: true });
  ids.forEach((id) => room.act(id, { type: "grown" }));
  assert.equal(await room.host({ do: "start" }), null);
  assert.equal(told[1].adult, true);
  t.mock.timers.tick(40);
  assert.ok(seen.at(-1).view && !seen.at(-1).asks);
});
