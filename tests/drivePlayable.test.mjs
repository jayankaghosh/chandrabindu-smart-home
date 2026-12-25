import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";
import { film, readMp4 } from "./mkvFixture.mjs";

// Route files use the app's "@/" alias, extensionless imports and next/headers, which plain node can't resolve.
const repo = path.resolve(import.meta.dirname, "..");
globalThis.playableTest = { token: "" };
const fakeHeaders = `data:text/javascript,${encodeURIComponent(
  "export const cookies=()=>({get:()=>undefined});export const headers=()=>new Headers({authorization:'Bearer '+globalThis.playableTest.token});",
)}`;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "next/headers") return { url: fakeHeaders, shortCircuit: true };
    if (spec === "next/server") return next("next/server.js", ctx);
    const base = spec.startsWith("@/") ? path.join(repo, spec.slice(2))
      : spec.startsWith(".") && ctx.parentURL?.startsWith("file:") ? path.resolve(path.dirname(new URL(ctx.parentURL).pathname), spec) : null;
    if (base && !path.extname(base) && fs.existsSync(base + ".ts")) return next("file://" + base + ".ts", ctx);
    if (spec.startsWith("@/")) return next("file://" + base, ctx);
    return next(spec, ctx);
  },
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "playable-"));
process.chdir(dir);
const drive = path.join(dir, "drive");
fs.mkdirSync(path.join(drive, "Drive/ravi"), { recursive: true });
fs.mkdirSync(path.join(drive, "Theatre/Films"), { recursive: true });
process.env.DRIVE_ROOT = drive;
process.env.LAN_SUBNETS = "192.168.1.0/24";

const config = await import("../lib/config.ts");
config.setPassword("owner-pass");
config.addUser("ravi", "ravi-pass");
config.addUser("mina", "mina-pass");
const auth = await import("../lib/auth.ts");
const { GET: playable } = await import("../app/api/drive/playable/route.ts");
const { GET: file } = await import("../app/api/drive/file/route.ts");
const heads = await import("../lib/mkvHeads.ts");

const as = (username, role = "user") => { globalThis.playableTest.token = username ? auth.createSessionToken({ username, role }) : ""; };
const req = (route, q, headers = {}) =>
  new Request(`http://192.168.1.2/api/drive/${route}?${new URLSearchParams(q)}`, { headers: { "x-real-ip": "192.168.1.9", ...headers } });
const askOnly = async (p) => { const r = await playable(req("playable", { path: p })); return { status: r.status, body: await r.json() }; };
const get = (p, headers) => file(req("file", { path: p, as: "mp4" }, headers));
const put = (rel, bytes) => fs.writeFileSync(path.join(drive, rel), bytes);
const cache = path.join(dir, "data", "drive-mp4heads");
const tick = () => new Promise((r) => setTimeout(r, 5));
const bytesOf = async (r) => Buffer.from(await r.arrayBuffer());

// The hub no longer scans by itself, so tests that need a header scan first.
const ask = async (p) => {
  const abs = path.join(fs.realpathSync(drive), p);
  if (/\.mkv$/.test(p) && fs.existsSync(abs)) await heads.canShowAsMp4(abs, fs.statSync(abs));
  return askOnly(p);
};

test("asking about a film never scans it", async () => {
  put("Theatre/Films/unread.mkv", film().bytes);
  const abs = path.join(fs.realpathSync(drive), "Theatre/Films/unread.mkv");
  as("ravi");
  assert.deepEqual(await askOnly("Theatre/Films/unread.mkv"), { status: 200, body: { as: null } });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(heads.storedHead(abs, fs.statSync(abs)), null);
  for (const f of ["app/layout.tsx", "app/api/drive/playable/route.ts"]) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /startPreparingFilms|canShowAsMp4/, f);
  }
});

test("ask, then play: the header, then the untouched file", async () => {
  as("ravi");
  const f = film();
  put("Theatre/Films/a.mkv", f.bytes);
  const early = await get("Theatre/Films/a.mkv");
  assert.equal(early.status, 409, "never the original bytes");
  assert.deepEqual(await ask("Theatre/Films/a.mkv"), { status: 200, body: { as: "mp4" } });
  const r = await get("Theatre/Films/a.mkv");
  const all = await bytesOf(r);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "video/mp4");
  assert.equal(r.headers.get("accept-ranges"), "bytes");
  assert.equal(Number(r.headers.get("content-length")), all.length);
  assert.ok(readMp4(all).mdat.equals(f.bytes));

  const n = all.length, edge = n - f.bytes.length;
  const ranges = [[0, 0], [0, n - 1], [edge - 1, edge], [edge - 5, edge + 5], [0, edge - 1], [edge, edge], [edge, n - 1], [n - 1, n - 1]];
  for (const [a, b] of ranges) {
    const x = await get("Theatre/Films/a.mkv", { range: `bytes=${a}-${b}` });
    assert.equal(x.status, 206);
    assert.equal(x.headers.get("content-range"), `bytes ${a}-${b}/${n}`);
    assert.equal(x.headers.get("content-length"), String(b - a + 1));
    assert.ok((await bytesOf(x)).equals(all.subarray(a, b + 1)), `${a}-${b}`);
  }
  assert.ok((await bytesOf(await get("Theatre/Films/a.mkv", { range: "bytes=-10" }))).equals(all.subarray(n - 10)));
  const over = await get("Theatre/Films/a.mkv", { range: `bytes=${n}-` });
  assert.equal(over.status, 416);
  assert.equal(over.headers.get("content-range"), `bytes */${n}`);
});

test("a player that hangs up mid-film stops the read cleanly", async () => {
  as("ravi");
  const big = film({ n: 5000 });
  put("Theatre/Films/long.mkv", big.bytes);
  assert.equal((await ask("Theatre/Films/long.mkv")).body.as, "mp4");
  const errors = [];
  const caught = (e) => errors.push(e);
  process.on("uncaughtException", caught);
  for (let i = 0; i < 20; i++) {
    // Both ways of asking: as MP4, and the plain file.
    const r = (await (i % 2 ? get("Theatre/Films/long.mkv") : file(req("file", { path: "Theatre/Films/long.mkv" })))).body.getReader();
    for (let k = 0; k < (i >> 1) % 6; k++) await r.read();
    await tick(); // the file is paused by now, so the next read has to start it again
    const pending = r.read();
    await r.cancel();
    await pending;
    await tick();
  }
  process.off("uncaughtException", caught);
  assert.deepEqual(errors, []);
});

test("without `as` the file is served as it always was", async () => {
  as("ravi");
  const r = await file(req("file", { path: "Theatre/Films/a.mkv" }));
  assert.equal(r.headers.get("content-type"), "video/x-matroska");
  assert.ok((await bytesOf(r)).equals(fs.readFileSync(path.join(drive, "Theatre/Films/a.mkv"))));
});

test("files that can't be shown that way: null, and 409", async () => {
  as("ravi");
  put("Theatre/Films/b.mp4", "x");
  put("Theatre/Films/bad.mkv", "not a film");
  put("Theatre/Films/empty.mkv", "");
  for (const p of ["Theatre/Films/b.mp4", "Theatre/Films/bad.mkv", "Theatre/Films/empty.mkv"]) {
    for (let i = 0; i < 2; i++) assert.deepEqual(await ask(p), { status: 200, body: { as: null } }, p);
    assert.equal((await get(p)).status, 409, p);
  }
});

test("both routes keep the file route's checks", async () => {
  put("Drive/ravi/home.mkv", film().bytes);
  fs.symlinkSync(path.join(drive, "Theatre/Films/a.mkv"), path.join(drive, "Theatre/Films/link.mkv"));
  const both = async (p) => [(await ask(p)).status, (await get(p)).status];
  as("ravi");
  assert.deepEqual(await both("Drive/ravi/home.mkv"), [200, 200]);
  assert.deepEqual(await both("Theatre/Films/link.mkv"), [404, 404], "symlink");
  assert.deepEqual(await both("Theatre/Films/none.mkv"), [404, 404]);
  assert.deepEqual(await both("Theatre/Films"), [400, 400], "folder");
  assert.deepEqual(await both("../x.mkv"), [400, 400]);
  assert.equal((await playable(req("playable", { path: "Theatre/Films/a.mkv" }, { "x-real-ip": "8.8.8.8" }))).status, 403, "away from home");
  assert.equal((await get("Theatre/Films/a.mkv", { "x-real-ip": "8.8.8.8" })).status, 403);
  as("mina");
  assert.deepEqual(await both("Drive/ravi/home.mkv"), [404, 404], "someone else's folder");
  as("");
  assert.deepEqual(await both("Theatre/Films/a.mkv"), [401, 401]);
});

test("a changed file never gets the old header, and the old one is cleared", async () => {
  as("ravi");
  put("Theatre/Films/c.mkv", film().bytes);
  const before = fs.readdirSync(cache).length;
  await ask("Theatre/Films/c.mkv");
  assert.equal(fs.readdirSync(cache).length, before + 1);
  const next = film({ n: 30 });
  put("Theatre/Films/c.mkv", next.bytes);
  assert.equal((await get("Theatre/Films/c.mkv")).status, 409);
  assert.equal((await ask("Theatre/Films/c.mkv")).body.as, "mp4");
  assert.ok(readMp4(await bytesOf(await get("Theatre/Films/c.mkv"))).mdat.equals(next.bytes));
  assert.equal(fs.readdirSync(cache).length, before + 1);
  // Same size, new time.
  fs.utimesSync(path.join(drive, "Theatre/Films/c.mkv"), new Date(), new Date(Date.now() + 5000));
  assert.equal((await get("Theatre/Films/c.mkv")).status, 409);
});

test("the cache stays under its cap, dropping the least recently used and any half-written file", () => {
  const d = fs.mkdtempSync(path.join(dir, "cap-"));
  ["old", "mid", "new"].forEach((n, i) => {
    fs.writeFileSync(path.join(d, n), Buffer.alloc(100));
    fs.utimesSync(path.join(d, n), 1000 + i, 1000 + i);
  });
  fs.writeFileSync(path.join(d, "x.tmp"), "half");
  heads.prune(d, 250);
  assert.deepEqual(fs.readdirSync(d).sort(), ["mid", "new"]);
});

test("requests for one film share a scan", async () => {
  let runs = 0, done;
  const work = () => { runs++; return new Promise((r) => (done = r)); };
  const a = heads.headJob("same", work), b = heads.headJob("same", work);
  await tick();
  done();
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  assert.equal(runs, 1);
});

test("one scan at a time, and a film someone is waiting for goes first", async () => {
  const order = [], finish = {};
  const work = (k) => () => { order.push(k); return new Promise((r) => (finish[k] = r)); };
  const a = heads.headJob("a", work("a"));
  const gone = new AbortController();
  const b = heads.headJob("b", work("b"), { signal: gone.signal });
  const c = heads.headJob("c", work("c"));
  gone.abort();
  assert.equal(await b, false);
  assert.deepEqual(order, ["a"]);
  finish.a();
  await a;
  await tick();
  assert.deepEqual(order, ["a", "c"]);
  finish.c();
  await c;
  await tick();
  assert.deepEqual(order, ["a", "c", "b"], "the abandoned one still gets done");
  finish.b();
  await tick();
});

test("waiting stops at the limit while the scan carries on", async () => {
  assert.equal(heads.HEAD_WAIT_MS, 20_000);
  let finish, finished = false;
  const work = () => new Promise((r) => (finish = r)).then(() => { finished = true; });
  assert.equal(await heads.headJob("slow", work, { waitMs: 10 }), false);
  const again = heads.headJob("slow", work);
  finish();
  assert.equal(await again, true);
  assert.ok(finished);
});

test("a failed scan answers and lets the next one run", async () => {
  assert.equal(await heads.headJob("boom", async () => { throw new Error("disk"); }), true);
  assert.equal(await heads.headJob("after", async () => {}), true);
});

test("films are prepared ahead: finished MKVs only, newest first, each once", async () => {
  const at = (rel, minutesAgo) => { const d = new Date(Date.now() - minutesAgo * 60_000); fs.utimesSync(path.join(drive, rel), d, d); };
  fs.mkdirSync(path.join(drive, "Theatre/New"));
  put("Theatre/New/old.mkv", film().bytes); at("Theatre/New/old.mkv", 60);
  put("Theatre/New/recent.mkv", film({ n: 60 }).bytes); at("Theatre/New/recent.mkv", 20);
  put("Theatre/New/downloading.mkv", film({ n: 70 }).bytes); at("Theatre/New/downloading.mkv", 1);
  put("Theatre/New/.hidden.mkv", film({ n: 80 }).bytes); at("Theatre/New/.hidden.mkv", 60);
  put("Theatre/New/song.mp4", film().bytes); at("Theatre/New/song.mp4", 60);
  const stored = (rel) => { const abs = path.join(fs.realpathSync(drive), rel); return heads.storedHead(abs, fs.statSync(abs)); };
  const done = [];
  await heads.prepareFilms(drive, (rel) => done.push(rel));
  assert.deepEqual(done.filter((r) => r.startsWith("Theatre/New/")), ["Theatre/New/recent.mkv", "Theatre/New/old.mkv"]);
  assert.ok(stored("Theatre/New/old.mkv").size && stored("Theatre/New/recent.mkv").size);
  assert.equal(stored("Theatre/New/downloading.mkv"), null);
  await heads.prepareFilms(drive, (rel) => done.push(rel));
  assert.equal(done.filter((r) => r === "Theatre/New/old.mkv").length, 1);
});

test("preparing ahead gives way to a film someone is waiting for, then carries on", async () => {
  fs.mkdirSync(path.join(drive, "Theatre/Way"));
  put("Theatre/Way/ahead.mkv", film({ n: 90 }).bytes);
  put("Theatre/Way/wanted.mkv", film({ n: 100 }).bytes);
  const old = new Date(Date.now() - 3_600_000);
  fs.utimesSync(path.join(drive, "Theatre/Way/ahead.mkv"), old, old);
  const abs = path.join(fs.realpathSync(drive), "Theatre/Way/ahead.mkv");
  as("ravi");
  let asked;
  const read = fs.promises.open;
  fs.promises.open = async (p, ...a) => {
    if (p === abs) { fs.promises.open = read; asked = ask("Theatre/Way/wanted.mkv"); await tick(); }
    return read(p, ...a);
  };
  const turns = [];
  await heads.prepareFilms(drive, (rel) => turns.push([rel, !!heads.storedHead(abs, fs.statSync(abs))]));
  assert.deepEqual((await asked).body, { as: "mp4" });
  assert.deepEqual(turns, [["Theatre/Way/ahead.mkv", false], ["Theatre/Way/ahead.mkv", true]], "stopped, then done again");
  assert.ok(heads.storedHead(abs, fs.statSync(abs)).size);
});

const oldFilm = (rel, n) => {
  fs.mkdirSync(path.dirname(path.join(drive, rel)), { recursive: true });
  put(rel, film({ n }).bytes);
  const d = new Date(Date.now() - 3_600_000);
  fs.utimesSync(path.join(drive, rel), d, d);
  return path.join(fs.realpathSync(drive), rel);
};

test("a film that can't be read is tried once, and the others are still prepared", async (t) => {
  t.mock.method(console, "error", () => {});
  const bad = oldFilm("Theatre/Bad/bad.mkv", 110), good = oldFilm("Theatre/Bad/good.mkv", 120);
  const open = fs.promises.open;
  let tries = 0;
  t.mock.method(fs.promises, "open", (p, ...a) => (p === bad ? (tries++, Promise.reject(new Error("EIO"))) : open(p, ...a)));
  for (let i = 0; i < 3; i++) await heads.prepareFilms(drive);
  assert.equal(tries, 1);
  assert.ok(heads.storedHead(good, fs.statSync(good)).size);
});

test("a full cache stops preparing instead of dropping headers to make others", async () => {
  const abs = oldFilm("Theatre/Full/a.mkv", 130);
  const before = fs.readdirSync(cache).sort();
  await heads.prepareFilms(drive, undefined, 1);
  assert.deepEqual(fs.readdirSync(cache).sort(), before);
  await heads.prepareFilms(drive);
  assert.ok(heads.storedHead(abs, fs.statSync(abs)).size);
});

test("a film that arrives while others are prepared is next", async () => {
  oldFilm("Theatre/Late/a.mkv", 140); oldFilm("Theatre/Late/b.mkv", 150);
  const done = [];
  await heads.prepareFilms(drive, (rel) => {
    if (!done.length) {
      oldFilm("Theatre/Late/new.mkv", 160);
      const d = new Date(Date.now() - 20 * 60_000);
      fs.utimesSync(path.join(drive, "Theatre/Late/new.mkv"), d, d);
    }
    done.push(rel);
  });
  assert.equal(done.length, 3);
  assert.equal(done[1], "Theatre/Late/new.mkv");
});

test("a film opened and left gives way to the next one", async () => {
  const left = oldFilm("Theatre/Left/left.mkv", 170);
  oldFilm("Theatre/Left/next.mkv", 180);
  as("ravi");
  const gone = new AbortController();
  const open = fs.promises.open;
  let asked;
  fs.promises.open = async (p, ...a) => {
    if (p === left) { fs.promises.open = open; gone.abort(); await tick(); asked = ask("Theatre/Left/next.mkv"); await tick(); }
    return open(p, ...a);
  };
  assert.equal(await heads.canShowAsMp4(left, fs.statSync(left), gone.signal), false);
  await tick(); await tick(); await tick();
  assert.deepEqual((await asked).body, { as: "mp4" });
  for (let i = 0; i < 50 && !heads.storedHead(left, fs.statSync(left)); i++) await tick();
  assert.ok(heads.storedHead(left, fs.statSync(left)).size, "then finished");
});

test("the cache keeps its can't-be-shown markers when it is pruned", () => {
  const d = fs.mkdtempSync(path.join(dir, "marks-"));
  fs.writeFileSync(path.join(d, "marker"), "");
  fs.utimesSync(path.join(d, "marker"), 1, 1);
  fs.writeFileSync(path.join(d, "big"), "xxxx");
  heads.prune(d, 3);
  assert.deepEqual(fs.readdirSync(d), ["marker"]);
});

test("films that can't be read don't stop the rest being prepared", async (t) => {
  t.mock.method(console, "error", () => {});
  const good = oldFilm("Theatre/Season/good.mkv", 190);
  const bad = Array.from({ length: 6 }, (_, i) => oldFilm(`Theatre/Season/bad${i}.mkv`, 200 + i * 10));
  for (const b of bad) { const d = new Date(Date.now() - 1_800_000); fs.utimesSync(b, d, d); }
  const open = fs.promises.open;
  t.mock.method(fs.promises, "open", (p, ...a) => (bad.includes(p) ? Promise.reject(new Error("EACCES")) : open(p, ...a)));
  await heads.prepareFilms(drive);
  assert.equal(heads.storedHead(good, fs.statSync(good)), null, "a round stops after 5 in a row");
  await heads.prepareFilms(drive);
  assert.ok(heads.storedHead(good, fs.statSync(good)).size);
});

test("a film whose details never settle is not read over and over", async (t) => {
  t.mock.method(console, "error", () => {});
  const abs = oldFilm("Theatre/Odd/odd.mkv", 270);
  const open = fs.promises.open;
  let tries = 0;
  t.mock.method(fs.promises, "open", async (p, ...a) => {
    const fh = await open(p, ...a);
    if (p === abs) { if (++tries > 20) throw new Error("spinning"); fh.stat = async () => ({ size: 1, mtimeMs: 1 }); }
    return fh;
  });
  await heads.prepareFilms(drive);
  assert.equal(tries, 1);
});

test("nothing is prepared when the hub's own disk is nearly full", async (t) => {
  const abs = oldFilm("Theatre/Space/a.mkv", 280);
  const m = t.mock.method(fs, "statfsSync", () => ({ bavail: 100, bsize: 4096 }));
  await heads.prepareFilms(drive);
  assert.equal(heads.storedHead(abs, fs.statSync(abs)), null);
  m.mock.restore();
  await heads.prepareFilms(drive);
  assert.ok(heads.storedHead(abs, fs.statSync(abs)).size);
});

test("films people opened are all prepared, before the ones nobody asked for", async () => {
  const first = oldFilm("Theatre/Asked/first.mkv", 290), ahead = oldFilm("Theatre/Asked/ahead.mkv", 310);
  oldFilm("Theatre/Asked/second.mkv", 300);
  const order = [];
  const open = fs.promises.open;
  fs.promises.open = async (p, ...a) => { order.push(path.basename(p)); return open(p, ...a); };
  try {
    as("ravi");
    const gone = new AbortController();
    let second;
    const real = fs.promises.open;
    fs.promises.open = async (p, ...a) => {
      const fh = await real(p, ...a);
      if (p === first && !second) { gone.abort(); await tick(); second = ask("Theatre/Asked/second.mkv"); await tick(); }
      return fh;
    };
    assert.equal(await heads.canShowAsMp4(first, fs.statSync(first), gone.signal), false);
    const sweep = heads.prepareFilms(drive);
    while (!second) await tick();
    assert.deepEqual((await second).body, { as: "mp4" });
    await sweep;
  } finally {
    fs.promises.open = open;
  }
  assert.ok(heads.storedHead(first, fs.statSync(first)).size);
  assert.ok(heads.storedHead(ahead, fs.statSync(ahead)).size);
  assert.deepEqual(order.filter((f) => !f.endsWith(".tmp")).slice(0, 4), ["first.mkv", "second.mkv", "first.mkv", "ahead.mkv"]);
});
