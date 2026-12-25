// A user the admin turned off is out everywhere and can't get back in, but nothing of theirs is lost.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

const repo = path.resolve(import.meta.dirname, "..");
const ctx = (globalThis.disabledTest = { token: "" });
const fakeHeaders = `data:text/javascript,${encodeURIComponent(
  "export const cookies=()=>({get:()=>undefined});export const headers=()=>new Headers({authorization:'Bearer '+globalThis.disabledTest.token});",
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
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "disabled-")));

const config = await import("../lib/config.ts");
config.setPassword("owner-pass");
config.addUser("ravi", "ravi-pass");
config.addUser("mia", "mia-pass", "admin");
const auth = await import("../lib/auth.ts");
const { PUT } = await import("../app/api/users/[username]/route.ts");
const { POST: login } = await import("../app/api/auth/login/route.ts");
const { POST: redeem } = await import("../app/api/pairing/token/route.ts");
const { createPairingCode } = await import("../lib/pairing.ts");
const { writeProfile, readProfile } = await import("../lib/profiles.ts");
const { toggleFavourite, readFavourites } = await import("../lib/favourites.ts");

const tokenFor = (username, paired) => auth.createSessionToken({ username, role: config.currentIdentity(username).role, paired });
const post = (body) => new Request("http://hub/x", { method: "POST", body: JSON.stringify(body) });
const turn = (by, username, disabled) => {
  ctx.token = tokenFor(by);
  return PUT(new Request("http://hub/x", { method: "PUT", body: JSON.stringify({ disabled }) }), { params: { username } });
};
const status = (token) => { ctx.token = token; return auth.guard()?.status ?? 200; };

test("turned off: signed out everywhere, no way back in, and nothing lost once turned on again", async () => {
  writeProfile("ravi", { name: "Ravi K" });
  toggleFavourite("ravi", "d1", "switch_1", true);
  const phone = tokenFor("ravi");
  const tv = tokenFor("ravi", true);
  const { code } = createPairingCode("ravi");
  assert.equal((await turn("admin", "ravi", true)).status, 200);

  assert.deepEqual([status(phone), status(tv)], [401, 401]);
  const refused = await login(post({ username: "ravi", password: "ravi-pass" }));
  assert.equal(refused.status, 403);
  assert.match((await refused.json()).error, /turned off/);
  assert.equal((await login(post({ username: "ravi", password: "wrong" }))).status, 401, "only the right password learns it is off");
  assert.equal((await redeem(post({ code }))).status, 401, "a code made before counts for nothing");
  assert.equal(config.listUsers().find((u) => u.username === "ravi").disabled, true);

  assert.equal((await turn("mia", "ravi", false)).status, 200);
  assert.equal((await login(post({ username: "ravi", password: "ravi-pass" }))).status, 200);
  assert.deepEqual([status(phone), status(tv)], [200, 200]);
  assert.equal(readProfile("ravi").name, "Ravi K");
  assert.equal(readFavourites("ravi").length, 1);
});

test("nobody turns off themselves or the owner, and a standard user turns off nobody", async () => {
  assert.equal((await turn("mia", "mia", true)).status, 400);
  assert.equal((await turn("mia", "admin", true)).status, 400);
  assert.equal((await turn("ravi", "mia", true)).status, 403);
  assert.ok(config.currentIdentity("mia"));
});
