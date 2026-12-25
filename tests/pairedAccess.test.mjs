// A device signed in with a pairing code never gets more than standard access.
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "paired-"));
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
const { POST: mint } = await import("../app/api/pairing/code/route.ts");
const { POST: redeem } = await import("../app/api/pairing/token/route.ts");
const { POST: enroll } = await import("../app/api/auth/2fa/enroll/route.ts");
const { POST: password } = await import("../app/api/auth/password/route.ts");
const { requireDrive } = await import("../lib/driveApi.ts");

const signIn = (token) => { globalThis.pairedTest.token = token; };
const post = (body = {}) => new Request("http://192.168.1.2/x", { method: "POST", body: JSON.stringify(body) });
const driveReq = (method) => new Request("http://192.168.1.2/api/drive/entry", { method, headers: { "x-real-ip": "192.168.1.9" } });

async function pairAs(username) {
  signIn(auth.createSessionToken({ username, role: "admin" }));
  const { code } = await (await mint(post())).json();
  return (await redeem(post({ code }))).json();
}

for (const username of ["admin", "ravi"]) {
  test(`${username}'s code signs a device in with standard access`, async () => {
    const r = await pairAs(username);
    assert.equal(r.username, username);
    assert.equal(r.role, "user", "the device is told it is a standard user");
    const s = auth.readSessionToken(r.token);
    assert.equal(s.role, "user", "and the server treats it as one");
    signIn(r.token);
    assert.equal(auth.guard(), null, "it can use the house");
    assert.equal(auth.guard({ admin: true }).status, 403);
  });
}

test("a password sign-in keeps the account's own role", () => {
  assert.equal(auth.readSessionToken(auth.createSessionToken({ username: "ravi", role: "admin" })).role, "admin");
});

test("a paired device can't get a full sign-in back", async () => {
  signIn((await pairAs("admin")).token);
  assert.equal((await enroll()).status, 403, "authenticator setup");
  assert.equal((await password(post({ currentPassword: "owner-pass", newPassword: "other-pass" }))).status, 403, "password");
  assert.equal((await mint(post())).status, 403, "another code");
});

test("a paired device reads the drive but changes nothing, even its own folder", async () => {
  signIn((await pairAs("ravi")).token);
  const read = requireDrive(driveReq("GET"));
  assert.equal(read.session?.role, "user");
  for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
    const res = requireDrive(driveReq(m));
    assert.equal(res.status, 403, m);
    assert.match((await res.json()).error, /only view/, m);
  }
  signIn(auth.createSessionToken({ username: "ravi", role: "admin" }));
  assert.equal(requireDrive(driveReq("DELETE")).session?.role, "admin", "a password sign-in still can");
});

test("a paired TV may still say what it likes, for its own person and only at home", async () => {
  const taste = await import("../app/api/drive/taste/route.ts");
  const put = (body, ip = "192.168.1.9") =>
    taste.PUT(new Request("http://192.168.1.2/api/drive/taste", { method: "PUT", headers: { "x-real-ip": ip }, body: JSON.stringify(body) }));
  signIn((await pairAs("ravi")).token);
  assert.deepEqual((await (await put({ id: "ravi/film.mp4", rating: 1 })).json()).ratings, { "ravi/film.mp4": 1 });
  assert.equal((await put({ id: "ravi/film.mp4", rating: 5 })).status, 400);
  assert.equal((await put({ id: "x", rating: 1 }, "8.8.8.8")).status, 403, "away from home");
  signIn((await pairAs("admin")).token);
  const mine = await taste.GET(new Request("http://192.168.1.2/api/drive/taste", { headers: { "x-real-ip": "192.168.1.9" } }));
  assert.deepEqual((await mine.json()).ratings, {}, "each person has their own");
});

test("a paired TV may use the AI search, only at home", async () => {
  const { POST } = await import("../app/api/drive/ai-search/route.ts");
  const ask = (body, ip = "192.168.1.9") =>
    POST(new Request("http://192.168.1.2/api/drive/ai-search", { method: "POST", headers: { "x-real-ip": ip }, body: JSON.stringify(body) }));
  signIn((await pairAs("ravi")).token);
  assert.equal((await ask({ q: "nolan" }, "8.8.8.8")).status, 403, "away from home");
  for (const q of ["  ", 5, "x".repeat(61)]) assert.equal((await ask({ q })).status, 400);
  const off = await ask({ q: "nolan" });
  assert.equal(off.status, 503);
  assert.match((await off.json()).error, /Turn on AI/);
});
