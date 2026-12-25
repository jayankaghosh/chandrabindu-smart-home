// The devices someone linked with a code: listed for them alone, and signed out for good when revoked.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

const repo = path.resolve(import.meta.dirname, "..");
const ctx = (globalThis.linkedTest = { token: "" });
const fakeHeaders = `data:text/javascript,${encodeURIComponent(
  "export const cookies=()=>({get:()=>undefined});export const headers=()=>new Headers({authorization:'Bearer '+globalThis.linkedTest.token});",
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
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "linked-"));
process.chdir(dir);

const config = await import("../lib/config.ts");
config.setPassword("owner-pass");
config.addUser("ravi", "ravi-pass", "user");
const auth = await import("../lib/auth.ts");
const { POST: mint } = await import("../app/api/pairing/code/route.ts");
const { POST: redeem } = await import("../app/api/pairing/token/route.ts");
const { GET, PUT, DELETE } = await import("../app/api/pairing/devices/route.ts");
const { POST: logout } = await import("../app/api/auth/logout/route.ts");

const web = (username) => { ctx.token = auth.createSessionToken({ username, role: "user" }); };
const post = (body = {}) => new Request("http://hub/x", { method: "POST", body: JSON.stringify(body) });
async function link(username, client) {
  web(username);
  const { code } = await (await mint(post())).json();
  return (await (await redeem(post({ code, client }))).json()).token;
}
const list = async (username) => { web(username); return (await (await GET()).json()).devices; };
const revoke = (id) => DELETE(new Request(`http://hub/api/pairing/devices?id=${id}`, { method: "DELETE" }));

test("each person sees the devices they linked, never a token", async () => {
  const token = await link("ravi", "vega-tv");
  await link("ravi", "android-tv");
  await link("admin", "telegram");
  assert.deepEqual((await list("ravi")).map((d) => d.client).sort(), ["android-tv", "vega-tv"]);
  assert.deepEqual((await list("admin")).map((d) => d.client), ["telegram"]);
  assert.ok(!fs.readFileSync(path.join(dir, "data/linkedDevices.json"), "utf8").includes(token.split(".")[2]));
});

test("a revoked device is signed out at once, and only that one", async () => {
  const [a, b] = [await link("ravi", "a"), await link("ravi", "b")];
  ctx.token = a;
  const watch = auth.sessionWatch();
  assert.equal(watch(), true);
  const { id } = (await list("ravi")).find((d) => d.client === "a");
  assert.equal((await revoke(id)).status, 200);
  assert.equal(watch(), false, "an open stream hears of it");
  ctx.token = a;
  assert.equal(auth.guard().status, 401);
  ctx.token = b;
  assert.equal(auth.guard(), null);
  assert.ok(!(await list("ravi")).some((d) => d.id === id));
});

test("nobody can revoke someone else's device, and a linked device can neither look nor revoke", async () => {
  const token = await link("ravi", "mine");
  const { id } = (await list("ravi")).find((d) => d.client === "mine");
  web("admin");
  assert.equal((await revoke(id)).status, 404);
  ctx.token = token;
  assert.equal(auth.guard(), null, "still signed in");
  assert.equal((await GET()).status, 403);
  assert.equal((await revoke(id)).status, 403);
});

test("a device is listed under what it says it is, and falls back to what the hub can tell", async () => {
  const { deviceLabel } = await import("../lib/linkedDevices.ts");
  const token = await link("admin", "vega-tv");
  ctx.token = token;
  const say = (b) => PUT(new Request("http://hub/x", { method: "PUT", body: JSON.stringify(b) }));
  await say({ model: "Fire TV Stick 4K", room: "Living Room" });
  assert.ok((await list("admin")).some((d) => d.label === "Living Room TV (Fire TV Stick 4K)"));
  assert.equal(deviceLabel({ client: "android-tv" }), "Android TV");
  assert.equal(deviceLabel({ client: "vega-tv", room: "TV Lounge" }), "TV Lounge (Fire TV)");
  assert.equal(deviceLabel({ client: "", agent: "okhttp/4.12" }), "Android TV");
  assert.equal(deviceLabel({ client: "", agent: "" }), "Linked device");
  web("admin");
  assert.equal((await say({ room: "Attic" })).status, 400, "a browser has no entry to describe");
});

test("signing out on the device takes it off the list and ends its token", async () => {
  const token = await link("ravi", "bye");
  ctx.token = token;
  await logout(post());
  assert.equal(auth.guard().status, 401);
  assert.ok(!(await list("ravi")).some((d) => d.client === "bye"));
});

test("a device linked before the list existed joins it when used, and a changed password empties it", async () => {
  const token = await link("ravi", "old");
  fs.rmSync(path.join(dir, "data/linkedDevices.json"));
  assert.deepEqual(await list("ravi"), []);
  ctx.token = token;
  auth.guard();
  const [d] = await list("ravi");
  assert.equal(d.client, "");
  assert.ok(Math.abs(d.linkedAt - Date.now()) < 5000);
  config.setUserPassword("ravi", "new-pass");
  assert.deepEqual(await list("ravi"), []);
});
