import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

// Route files use the app's "@/" alias, extensionless imports and next/headers, which plain node can't resolve.
const repo = path.resolve(import.meta.dirname, "..");
globalThis.foldersTest = { token: "" };
const fakeHeaders = `data:text/javascript,${encodeURIComponent(
  "export const cookies=()=>({get:()=>undefined});export const headers=()=>new Headers({authorization:'Bearer '+globalThis.foldersTest.token});",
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "folders-"));
process.chdir(dir);
const drive = path.join(dir, "drive");
for (const [p, s] of Object.entries({
  "Theatre/Dune (2021)/Dune.mkv": "film", "Theatre/Library/library.json": "{}", "Drive/Joy/Papers/tax.pdf": "tax", "Drive/Joy/Trip/beach.jpg": "sea",
  "Drive/mina/diary.txt": "dear", "Old/x.txt": "left behind",
})) {
  fs.mkdirSync(path.dirname(path.join(drive, p)), { recursive: true });
  fs.writeFileSync(path.join(drive, p), s);
}
process.env.DRIVE_ROOT = drive;
process.env.LAN_SUBNETS = "192.168.1.0/24";

const config = await import("../lib/config.ts");
config.setPassword("owner-pass");
config.addUser("mina", "mina-pass");
config.addUser("ravi", "ravi-pass");
const cfg = path.join(dir, "data", "config.json");
fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, "utf8")), driveFolders: { admin: "Joy" } }));
const auth = await import("../lib/auth.ts");
const routes = Object.fromEntries(await Promise.all(["list", "search", "file", "share", "folder", "upload", "entry"].map(async (r) => [r, await import(`../app/api/drive/${r}/route.ts`)])));

const as = (username, role = "user") => { globalThis.foldersTest.token = auth.createSessionToken({ username, role }); };
const headers = { "x-real-ip": "192.168.1.9" };
const get = (r, q) => routes[r].GET(new Request(`http://192.168.1.2/api/drive/${r}?${new URLSearchParams(q)}`, { headers }));
const send = async (r, method, body) => (await routes[r][method](new Request(`http://192.168.1.2/api/drive/${r}`, { method, headers, body: JSON.stringify(body) }))).status;
const list = async (scope, p = "") => {
  const r = await get("list", { scope, path: p });
  const d = await r.json();
  return r.ok ? { at: d.path, names: d.entries.map((e) => e.name), canWrite: d.canWrite } : r.status;
};
const find = async (scope, q) => (await (await get("search", { scope, q })).json()).entries.map((e) => e.name);
const opens = async (p) => (await get("file", { path: p })).status;

test("each person opens their own folder, Theatre, and nothing else", async () => {
  as("admin", "admin");
  assert.deepEqual(await list("mine"), { at: "Drive/Joy", names: ["Papers", "Trip"], canWrite: true });
  assert.deepEqual(await list("others"), { at: "", names: [], canWrite: false });
  assert.deepEqual(await list("theatre"), { at: "Theatre", names: ["Dune (2021)", "Library"], canWrite: true });
  assert.deepEqual(await list("shared"), { at: "", names: ["Drive", "Theatre"], canWrite: false });
  assert.deepEqual((await list("shared", "Drive")).names, ["Joy"]);
  // Not even the admin sees someone's private things, or what lies about at the top.
  for (const p of ["Drive/mina", "Old"]) assert.equal(await list("shared", p), 404, p);
  assert.equal(await opens("Drive/mina/diary.txt"), 404);
  assert.deepEqual(await find("shared", "diary"), []);
  as("mina");
  assert.deepEqual((await list("mine")).names, ["diary.txt"]);
  assert.equal((await list("theatre")).canWrite, false);
  assert.equal(await opens("Drive/Joy/Papers/tax.pdf"), 404);
  as("ravi");
  assert.deepEqual(await list("mine"), { at: "Drive/ravi", names: [], canWrite: true });
  assert.ok(fs.existsSync(path.join(drive, "Drive/ravi")), "made on the first visit");
});

test("what someone shares is in the others' Shared by others, and only that", async () => {
  as("admin", "admin");
  assert.equal(await send("share", "PUT", { path: "Drive/Joy/Trip", shared: true }), 200);
  assert.deepEqual((await list("others")).names, [], "never one's own");
  as("mina");
  assert.deepEqual(await list("others"), { at: "", names: ["Trip"], canWrite: false });
  assert.deepEqual(await list("others", "Drive/Joy/Trip"), { at: "Drive/Joy/Trip", names: ["beach.jpg"], canWrite: false });
  assert.deepEqual(await find("others", "beach"), ["beach.jpg"]);
  assert.deepEqual(await find("others", "dune"), []);
  assert.deepEqual(await find("theatre", "dune"), ["Dune (2021)", "Dune.mkv"].sort((a, b) => a.length - b.length));
  assert.equal(await opens("Drive/Joy/Trip/beach.jpg"), 200);
  assert.equal(await opens("Drive/Joy/Papers/tax.pdf"), 404);
});

test("nothing is added outside one's own folder, nor to a hidden one", async () => {
  as("admin", "admin");
  assert.equal(await send("folder", "POST", { path: "Theatre", name: "New film" }), 200);
  for (const p of ["", "Drive"]) assert.equal(await send("folder", "POST", { path: p, name: "x" }), 403, p);
  for (const p of ["Drive/mina", "Old"]) assert.equal(await send("folder", "POST", { path: p, name: "x" }), 404, p);
  assert.equal(await send("upload", "POST", { dir: "Drive/mina", name: "x", size: 1 }), 404);
  for (const p of ["Theatre", "Drive/Joy"]) assert.equal(await send("entry", "DELETE", { path: p }), 403, p);
  assert.equal(await send("entry", "DELETE", { path: "Drive/mina/diary.txt" }), 404);
  assert.equal(await send("entry", "PATCH", { path: "Drive/Joy/Papers", to: "Drive/mina" }), 404);
  as("mina");
  assert.equal(await send("folder", "POST", { path: "Theatre", name: "x" }), 403);
});

test("an app from before Theatre/ still finds the films by their old paths", async () => {
  as("mina");
  assert.equal(await opens("Library/library.json"), 200);
  assert.equal(await opens("Dune (2021)/Dune.mkv"), 200);
});
