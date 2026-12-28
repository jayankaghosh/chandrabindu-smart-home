// The TVs people signed in: found once each, in their room, and driven with a fixed set of keys through a stand-in adb.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

const repo = path.resolve(import.meta.dirname, "..");
const ctx = (globalThis.tvsTest = { token: "" });
const fakeHeaders = `data:text/javascript,${encodeURIComponent(
  "export const cookies=()=>({get:()=>undefined});export const headers=()=>new Headers({authorization:'Bearer '+globalThis.tvsTest.token});",
)}`;
registerHooks({
  resolve(spec, c, next) {
    if (spec === "next/headers") return { url: fakeHeaders, shortCircuit: true };
    if (spec === "next/server") return next("next/server.js", c);
    const base = spec.startsWith("@/") ? path.join(repo, spec.slice(2))
      : spec.startsWith(".") && c.parentURL?.startsWith("file:") ? path.resolve(path.dirname(new URL(c.parentURL).pathname), spec) : null;
    if (base && !path.extname(base) && fs.existsSync(base + ".ts")) return next("file://" + base + ".ts", c);
    if (spec.startsWith("@/")) return next("file://" + base, c);
    return next(spec, c);
  },
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tvs-"));
process.chdir(dir);
fs.mkdirSync("data");
const save = (name, v) => fs.writeFileSync(`data/${name}.json`, JSON.stringify(v));
// Says what "answer" holds for `connect` and `shell`, and writes down what it was asked.
fs.writeFileSync("adb", `#!/bin/sh
echo "$*" >> ${dir}/asked
case "$*" in *connect*) cat ${dir}/connect ;; *) [ -f ${dir}/connected ] || { echo "error: device not found" >&2; exit 1; }; cat ${dir}/shell ;; esac
case "$*" in *connect*) grep -q "^connected" ${dir}/connect && touch ${dir}/connected ;; esac
exit 0
`, { mode: 0o755 });
process.env.ADB_PATH = `${dir}/adb`;
const adb = (connect, shell = "") => {
  fs.writeFileSync("connect", connect);
  fs.writeFileSync("shell", shell);
  for (const f of ["asked", "connected"]) fs.rmSync(f, { force: true });
};
const asked = () => fs.readFileSync("asked", "utf8").trim().split("\n");

const config = await import("../lib/config.ts");
config.setPassword("owner-pass");
config.addUser("ravi", "ravi-pass", "user");
const auth = await import("../lib/auth.ts");
const { GET } = await import("../app/api/tvs/route.ts");
const { POST } = await import("../app/api/tvs/[id]/key/route.ts");
ctx.token = auth.createSessionToken({ username: "ravi", role: "user" });

const later = Date.now() + 1e9;
const dev = (o) => ({ id: Math.random().toString(36), username: "ravi", linkedAt: 1, seenAt: 1, expiresAt: later, stamp: "x", ...o });
save("catalog", { syncedAt: 1, rooms: [], devices: [] });
save("overrides", { extraRooms: [{ id: "r1", name: "Living Room" }, { id: "r2", name: "Bedroom" }] });
save("linkedDevices", { devices: [
  dev({ client: "android-tv", ip: "192.168.68.61", model: "Amazon X", room: "living room", seenAt: 5 }),
  dev({ client: "android-tv", ip: "192.168.68.61", model: "Amazon X", room: "", username: "admin", seenAt: 9 }),
  dev({ client: "android-tv", ip: "192.168.68.40", model: "Amazon X", room: "Living Room", seenAt: 2 }),
  dev({ client: "vega-tv", ip: "::ffff:192.168.68.56", model: "Fire TV", room: "Bedroom" }),
  dev({ client: "vega-tv", ip: "192.168.68.70", model: "Old", revoked: true }),
  dev({ client: "vega-tv", ip: "8.8.8.8", model: "Far away" }),
  dev({ client: "telegram", ip: "192.168.68.5" }),
] });
const list = async () => (await (await GET()).json()).tvs;
const press = async (id, key) => {
  const r = await POST(new Request("http://hub/x", { method: "POST", body: JSON.stringify({ key }) }), { params: { id } });
  return [r.status, (await r.json()).error];
};

const unchecked = { state: "unchecked", name: null, note: "This TV has to be checked before it can be controlled from here." };
test("each TV once, in its room, at home only", async () => {
  assert.deepEqual(await list(), [
    { id: "192.168.68.56", name: "Bedroom TV", model: "Fire TV", kind: "vega-tv", roomId: "r2", room: "Bedroom", set: unchecked },
    { id: "192.168.68.61", name: "Living Room TV", model: "Amazon X", kind: "android-tv", roomId: "r1", room: "Living Room", set: unchecked },
  ]);
});

test("keys go out in each TV's own words, connecting when needed", async () => {
  adb("connected to 192.168.68.61:5555");
  assert.deepEqual(await press("192.168.68.61", "volumeUp"), [200, undefined]);
  assert.deepEqual(asked().slice(-1), ["-s 192.168.68.61:5555 shell input keyevent 24"]);
  adb("connected to 192.168.68.56:5555", "Injecting Button Press As Driver: KEY_ENTER State: short");
  assert.deepEqual(await press("192.168.68.56", "ok"), [200, undefined]);
  assert.deepEqual(asked().slice(-1), ["-s 192.168.68.56:5555 shell inputd-cli button_press KEY_ENTER"]);
});

test("volume goes to the TV set, not the stick, once the set is known", async () => {
  adb("connected", "ok");
  save("tvSets", { "192.168.68.56": { name: "Samsung 6", brand: "samsung", ip: "127.0.0.1", port: 1, mac: "00:00:00:00:00:00" } });
  assert.deepEqual(await press("192.168.68.56", "volumeUp"), [502, "The TV can't be reached. Is it on?"]);
  assert.ok(!fs.existsSync("asked"));
  assert.equal((await press("192.168.68.56", "ok"))[0], 200);
  fs.rmSync("data/tvSets.json");
});

test("choosing the set checks it first, and says when it can't be controlled", async () => {
  const { sets } = await import("../lib/tvSets.ts");
  const route = await import("../app/api/tvs/[id]/set/route.ts");
  const id = "192.168.68.56", at = { params: { id } };
  const choose = async (choice) => { const r = await route.PUT(new Request("http://hub/x", { method: "PUT", body: JSON.stringify({ choice }) }), at); return [r.status, await r.json()]; };
  const user = ctx.token;
  assert.equal((await route.GET(new Request("http://hub/x"), at)).status, 403);
  assert.equal((await choose("none"))[0], 403);
  assert.equal((await (await GET()).json()).canSetUp, false);
  ctx.token = auth.createSessionToken({ username: "admin", role: "admin" });
  assert.equal((await (await GET()).json()).canSetUp, true);
  sets.find = async () => [{ ip: "192.168.68.78", name: "Samsung 6", model: "UA43", brand: "samsung", mac: "00:00:00:00:00:00" }, { ip: "192.168.68.79", name: "LG webOS TV", model: "OLED55" }];
  assert.deepEqual((await (await route.GET(new Request("http://hub/x"), at)).json()).choices.map((c) => [c.id, c.name, c.works]),
    [["192.168.68.78", "Samsung 6", true], ["192.168.68.79", "LG webOS TV", false], ["none", "My TV isn't here", false]]);
  assert.deepEqual((await (await route.GET(new Request("http://hub/x"), { params: { id: "192.168.68.61" } })).json()).choices.at(-1).id, "self");
  const own = await route.PUT(new Request("http://hub/x", { method: "PUT", body: JSON.stringify({ choice: "self" }) }), { params: { id: "192.168.68.61" } });
  assert.deepEqual((await own.json()).tv.set, { state: "ok", name: null, note: null });
  assert.deepEqual((await choose("192.168.68.78"))[1].tv.set, { state: "ok", name: "Samsung 6", note: null });
  const lg = "This TV can't be controlled from this app, because LG webOS TV isn't supported.";
  assert.deepEqual((await choose("192.168.68.79"))[1].tv.set, { state: "unsupported", name: "LG webOS TV", note: lg });
  adb("connected", "ok");
  assert.deepEqual(await press(id, "volumeUp"), [502, lg]);
  assert.ok(!fs.existsSync("asked"));
  assert.match((await choose("none"))[1].tv.set.note, /its model isn't supported/);
  for (const bad of ["8.8.8.8", "self", "__proto__", 5, null]) assert.equal((await choose(bad))[0], 400);
  fs.rmSync("data/tvSets.json");
  assert.match((await press(id, "mute"))[1], /has to be checked/);
  ctx.token = user;
});

test("nothing but the known keys, and only to a known TV", async () => {
  adb("connected");
  for (const key of ["19; reboot", "constructor", "", 24, null]) assert.equal((await press("192.168.68.61", key))[0], 400);
  assert.equal((await press("192.168.68.99", "ok"))[0], 404);
  assert.ok(!fs.existsSync("asked"));
});

test("says plainly why a TV didn't listen", async () => {
  adb("failed to authenticate to 192.168.68.61:5555");
  assert.match((await press("192.168.68.61", "ok"))[1], /Allow/);
  adb("failed to connect to '192.168.68.61:5555': Connection refused");
  assert.match((await press("192.168.68.61", "ok"))[1], /can't be reached/);
  adb("connected", 'invalid button value: ["KEY_X"]');
  assert.equal((await press("192.168.68.56", "ok"))[0], 502);
  process.env.ADB_PATH = "/nowhere/adb";
  assert.match((await press("192.168.68.61", "ok"))[1], /isn't set up/);
  process.env.ADB_PATH = `${dir}/adb`;
});

test("a locked room hides its TV and a locked app stops the remote", async () => {
  adb("connected");
  config.setRoomLock("r1", "secret");
  assert.deepEqual((await list()).map((t) => t.room), ["Bedroom"]);
  assert.equal((await press("192.168.68.61", "ok"))[0], 404);
  config.setAppLocked(true);
  assert.equal((await press("192.168.68.56", "ok"))[0], 423);
  config.setAppLocked(false);
  ctx.token = "";
  assert.equal((await GET()).status, 401);
  assert.equal((await press("192.168.68.56", "ok"))[0], 401);
});
