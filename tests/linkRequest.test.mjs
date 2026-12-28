// A TV shows a QR, a signed-in phone approves it, and the TV gets an ordinary pairing code.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

// Route files use the app's "@/" alias, extensionless imports and next/headers, which plain node can't resolve.
const repo = path.resolve(import.meta.dirname, "..");
globalThis.pairedTest = { token: "" };
const fakeHeaders = `data:text/javascript,${encodeURIComponent(
  "export const cookies=()=>({get:()=>undefined});export const headers=()=>new Headers({authorization:'Bearer '+globalThis.pairedTest.token});",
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "link-"));
process.chdir(dir);
const drive = path.join(dir, "drive");
fs.mkdirSync(path.join(drive, "ravi"), { recursive: true });
fs.writeFileSync(path.join(drive, "ravi", "film.mp4"), "x");
process.env.DRIVE_ROOT = drive;
process.env.LAN_SUBNETS = "192.168.1.0/24";

const config = await import("../lib/config.ts");
config.setPassword("owner-pass");
config.addUser("ravi", "ravi-pass", "admin");
const auth = await import("../lib/auth.ts");
const { POST: redeem } = await import("../app/api/pairing/token/route.ts");
const { POST: request } = await import("../app/api/pairing/request/route.ts");
const { POST: poll } = await import("../app/api/pairing/request/poll/route.ts");
const { GET: look, POST: approve } = await import("../app/api/pairing/approve/route.ts");
const { safeNext } = await import("../components/pages.ts");

const signIn = (token) => { globalThis.pairedTest.token = token; };
const post = (body = {}) => new Request("http://192.168.1.2/x", { method: "POST", headers: { "x-real-ip": "192.168.1.9" }, body: JSON.stringify(body) });
const person = () => signIn(auth.createSessionToken({ username: "ravi", role: "admin" }));
const ask = async (body = {}) => (await request(post({ client: "vega-tv", model: "Fire TV", hub: "http://192.168.1.2/", ...body }))).json();
const state = async (secret) => (await poll(post({ secret }))).json();
const see = (id) => look(new Request(`http://192.168.1.2/x?id=${id}`));

test("approved from a phone, the TV signs in with standard access, once", async () => {
  signIn("");
  const r = await ask();
  assert.equal(r.url, `http://192.168.1.2/link/${r.id}`);
  assert.ok(!JSON.stringify([r.url, r.qr]).includes(r.secret), "the QR gives the secret away to nobody");
  assert.ok(r.qr.length > 20 && r.qr.every((row) => row.length === r.qr.length && /^[01]+$/.test(row)));
  assert.deepEqual(await state(r.secret), { state: "waiting" });

  person();
  const about = await (await see(r.id)).json();
  assert.equal(about.device, "Fire TV");
  assert.equal(about.ip, "192.168.1.9");
  assert.equal((await approve(post({ id: r.id }))).status, 200);
  assert.equal((await approve(post({ id: r.id }))).status, 404, "it can't be approved twice");

  signIn("");
  const ok = await state(r.secret);
  assert.equal(ok.state, "approved");
  const again = await state(r.secret);
  assert.equal(again.state, "approved", "a lost answer is asked for again");
  const got = await (await redeem(post({ code: again.code, client: "vega-tv" }))).json();
  assert.equal(got.username, "ravi");
  assert.equal(got.role, "user");
});

test("nobody signed out, and no paired device, can look at or approve a request", async () => {
  const r = await ask();
  signIn("");
  assert.equal((await see(r.id)).status, 401);
  assert.equal((await approve(post({ id: r.id }))).status, 401);
  signIn(auth.createSessionToken({ username: "ravi", role: "user", paired: true }));
  assert.equal((await approve(post({ id: r.id }))).status, 403);
  assert.deepEqual(await state(r.secret), { state: "waiting" });
});

test("the id in the QR is no use for polling, and a request ends after 5 minutes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const r = await ask();
  assert.deepEqual(await state(r.id), { state: "gone" });
  t.mock.timers.tick(5 * 60_000 + 1);
  assert.deepEqual(await state(r.secret), { state: "gone" });
  person();
  assert.equal((await see(r.id)).status, 404);
  assert.equal((await approve(post({ id: r.id }))).status, 404);
});

test("only a web address becomes a QR, and the hub holds a limited number of requests", async () => {
  assert.equal((await request(post({ hub: "javascript:alert(1)" }))).status, 400);
  let last;
  for (let i = 0; i < 60; i++) last = await request(post({ hub: "http://192.168.1.2" }));
  assert.equal(last.status, 429);
});

test("signing in comes back to the page of the QR", () => {
  const id = "a".repeat(22);
  assert.equal(safeNext(`/link/${id}`), `/link/${id}`);
  assert.equal(safeNext("/link/x/y"), "/");
});
