// Several people share a TV: each has their own name and picture, and nobody acts as, or unlocks rooms for, someone else.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

const repo = path.resolve(import.meta.dirname, "..");
const ctx = (globalThis.profileTest = { token: "", cookies: {} });
const fakeHeaders = `data:text/javascript,${encodeURIComponent(
  "const c=globalThis.profileTest;export const cookies=()=>({get:n=>c.cookies[n]?{value:c.cookies[n]}:undefined});export const headers=()=>new Headers(c.token?{authorization:'Bearer '+c.token}:{});",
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
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "profiles-")));

const config = await import("../lib/config.ts");
config.setPassword("owner-pass");
config.addUser("ravi", "ravi-pass", "user");
const auth = await import("../lib/auth.ts");
const { GET, PUT } = await import("../app/api/profile/route.ts");
const { AVATARS } = await import("../lib/profiles.ts");

const as = (username) => { ctx.token = auth.createSessionToken({ username, role: "user", paired: true }); };
const put = (body) => PUT(new Request("http://hub/api/profile", { method: "PUT", body: JSON.stringify(body) }));
const mine = async () => { const { name, avatar } = await (await GET()).json(); return { name, avatar }; };

test("a paired TV sets its person's name and picture, each on its own, and nobody else's", async () => {
  as("ravi");
  assert.deepEqual(await mine(), { name: null, avatar: null });
  assert.equal((await put({ name: "  Ravi   Kumar " })).status, 200);
  assert.equal((await put({ avatar: AVATARS[0].id })).status, 200);
  assert.deepEqual(await mine(), { name: "Ravi Kumar", avatar: AVATARS[0].id });
  as("admin");
  assert.deepEqual(await mine(), { name: null, avatar: null });
});

test("an empty or overlong name, an unknown picture or nothing at all is refused and changes nothing", async () => {
  as("ravi");
  const before = await mine();
  for (const bad of [{ name: "  " }, { name: "x".repeat(25) }, { name: 5 }, { avatar: "../logo" }, {}, null]) assert.equal((await put(bad)).status, 400, JSON.stringify(bad));
  assert.deepEqual(await mine(), before);
  ctx.token = "";
  assert.equal((await GET()).status, 401);
  assert.equal((await put({ name: "x" })).status, 401);
});

test("each person picks how they read the time, and it keeps their name", async () => {
  as("ravi");
  const { name } = await mine();
  assert.equal((await (await GET()).json()).timeFormat, "12");
  assert.equal((await put({ timeFormat: "24" })).status, 200);
  for (const bad of ["13", 24, null, true]) assert.equal((await put({ timeFormat: bad })).status, 400, String(bad));
  const now = await (await GET()).json();
  assert.deepEqual([now.timeFormat, now.name], ["24", name]);
  as("admin");
  assert.equal((await (await GET()).json()).timeFormat, "12");
});

test("every picture offered is there: a square PNG with a see-through background, and nothing lies around unused", async () => {
  assert.ok(AVATARS.length >= 50, `${AVATARS.length}`);
  assert.equal(new Set(AVATARS.map((a) => a.id)).size, AVATARS.length);
  const files = fs.readdirSync(path.join(repo, "public/avatars")).filter((f) => f.endsWith(".png"));
  assert.deepEqual(files.sort(), AVATARS.map((a) => `${a.id}.png`).sort());
  for (const f of files) {
    const b = fs.readFileSync(path.join(repo, "public/avatars", f));
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20), b[25]], [256, 256, 6], f);
  }
});

test("the person a device names in its header wins over a cookie left by the one before", () => {
  ctx.cookies = { [auth.COOKIE_NAME]: auth.createSessionToken({ username: "admin", role: "admin" }) };
  as("ravi");
  assert.equal(auth.getSession().username, "ravi");
  assert.equal(auth.guard({ admin: true }).status, 403);
  ctx.token = "revoked";
  assert.equal(auth.getSession(), null, "a dead token never falls back to someone else's cookie");
  ctx.token = "";
  assert.equal(auth.getSession().username, "admin", "a browser still signs in by cookie");
  ctx.cookies = {};
});

test("a room one person unlocked stays locked for the next", () => {
  config.setRoomLock("study", "room-pass");
  as("ravi");
  ctx.cookies = { [auth.UNLOCK_COOKIE]: auth.serializeUnlocks({ study: config.getRoomLockStamp("study") }) };
  assert.equal(auth.isRoomAccessible("study"), true);
  as("admin");
  assert.equal(auth.isRoomAccessible("study"), false);
  as("ravi");
  assert.equal(auth.isRoomAccessible("study"), true, "and is still unlocked when they come back");
  ctx.cookies = {};
});
