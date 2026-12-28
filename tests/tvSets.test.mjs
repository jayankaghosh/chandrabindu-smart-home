// Volume, mute and power go to the TV set itself. The Samsung here is a stand-in that speaks its remote protocol.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, c, next) {
    const ts = spec.startsWith("./") && c.parentURL?.includes("/lib/") && new URL(`${spec}.ts`, c.parentURL);
    return next(ts && fs.existsSync(ts) ? ts.href : spec, c);
  },
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tvsets-"));
process.chdir(dir);
fs.mkdirSync("data");
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "k.pem", "-out", "c.pem", "-days", "2", "-subj", "/CN=tv"], { stdio: "ignore" });

const tv = { mode: "allow", keys: [], tokens: [], names: [], socks: [] };
const frame = (o) => {
  const b = Buffer.from(JSON.stringify(o));
  return Buffer.concat([b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]), b]);
};
const server = https.createServer({ key: fs.readFileSync("k.pem"), cert: fs.readFileSync("c.pem") });
server.on("upgrade", (req, sock) => {
  tv.socks.push(sock);
  sock.on("error", () => {});
  const url = new URL(req.url, "https://tv");
  tv.tokens.push(url.searchParams.get("token"));
  tv.names.push(Buffer.from(url.searchParams.get("name"), "base64").toString());
  const accept = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const hello = frame({ event: "ms.channel.connect", data: { clients: [{ pad: "x".repeat(200) }], token: "tok-1" } });
  // In two pieces, as a network may deliver it.
  tv.allow = () => { sock.write(hello.subarray(0, 50)); setTimeout(() => sock.write(hello.subarray(50)), 20); };
  if (tv.mode === "allow") tv.allow();
  if (tv.mode === "deny") sock.write(frame({ event: "ms.channel.unauthorized" }));
  sock.on("data", (d) => {
    while (d.length) {
      assert.ok(d[1] & 0x80, "a client's frames are masked");
      let n = d[1] & 127, at = 2;
      if (n === 126) { n = d.readUInt16BE(2); at = 4; }
      const body = Buffer.from(d.subarray(at + 4, at + 4 + n).map((b, i) => b ^ d[at + (i % 4)]));
      if ((d[0] & 15) === 1) tv.keys.push(JSON.parse(body.toString()).params.DataOfCmd);
      if ((d[0] & 15) === 10) tv.keys.push("pong");
      d = d.subarray(at + 4 + n);
    }
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
after(() => { tv.socks.forEach((s) => s.destroy()); server.close(); });

const STICK = "192.168.68.56";
const save = (o = {}) => fs.writeFileSync("data/tvSets.json", JSON.stringify({ [STICK]: { name: "Samsung", brand: "samsung", ip: "127.0.0.1", port: server.address().port, mac: "70:2a:d5:f7:09:66", ...o } }));
const saved = () => JSON.parse(fs.readFileSync("data/tvSets.json", "utf8"))[STICK];
const hangUp = async () => { tv.socks.splice(0).forEach((s) => s.destroy()); await new Promise((r) => setTimeout(r, 50)); Object.assign(tv, { mode: "allow", keys: [], tokens: [], names: [] }); };
const soon = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(f()); };
const { findSets, pressSet, sets } = await import("../lib/tvSets.ts");
sets.allowMs = 300;
sets.wakeMs = 300;
const woken = [];
sets.wake = (mac) => woken.push(mac);

test("finds what is on the network and checks what each one can do", async () => {
  const xml = (name, maker, model) => `<root><device><friendlyName>${name}</friendlyName><manufacturer>${maker}</manufacturer><modelName>${model}</modelName></device></root>`;
  const web = http.createServer((q, r) => {
    if (q.url === "/samsung.xml") return r.end(xml("[TV] Den &amp; Hall", "Samsung Electronics", "UA43"));
    if (q.url === "/lg.xml") return r.end(xml("LG webOS TV", "LG Electronics", "OLED55"));
    if (q.url === "/api/v2/") return r.end(JSON.stringify({ device: { type: "Samsung SmartTV", name: "[TV] Den", TokenAuthSupport: tv.old ? "false" : "true", wifiMac: "70:2A:D5:F7:09:66" } }));
    r.statusCode = 404; r.end();
  });
  await new Promise((r) => web.listen(0, "127.0.0.1", r));
  const at = web.address().port, real = sets.search;
  sets.samsungInfoPort = at;
  const search = (file, from = "127.0.0.1", host = "127.0.0.1") => { sets.search = async () => [{ ip: from, location: `http://${host}:${at}/${file}.xml` }]; };
  search("samsung");
  assert.deepEqual(await findSets([]), [{ ip: "127.0.0.1", name: "Den & Hall", model: "UA43", brand: "samsung", mac: "70:2A:D5:F7:09:66" }]);
  tv.old = true;
  assert.equal((await findSets([]))[0].brand, undefined, "a Samsung without this kind of remote");
  search("lg");
  assert.deepEqual(await findSets([]), [{ ip: "127.0.0.1", name: "LG webOS TV", model: "OLED55" }]);
  assert.deepEqual(await findSets(["127.0.0.1"]), [], "the stick itself isn't a set");
  search("lg", "192.168.250.250");
  assert.deepEqual(await findSets([]), [], "a device can only describe itself, not send the hub elsewhere");
  sets.search = real;
  web.close();
});

test("only volume, mute and power, and only for a stick with a set", async () => {
  assert.equal(await pressSet(STICK, "volumeUp"), false);
  save();
  assert.equal(await pressSet(STICK, "ok"), false);
  assert.equal(await pressSet("192.168.68.61", "volumeUp"), false);
  assert.equal(tv.tokens.length, 0);
});

test("the TV asks once, and its token is kept and used", async () => {
  save();
  for (const k of ["volumeUp", "volumeDown", "mute", "power"]) assert.equal(await pressSet(STICK, k), true);
  await soon(() => tv.keys.length === 4);
  assert.deepEqual(tv.keys, ["KEY_VOLUP", "KEY_VOLDOWN", "KEY_MUTE", "KEY_POWER"]);
  assert.deepEqual([tv.tokens, tv.names], [[null], ["Chandrabindu"]]);
  assert.equal(saved().token, "tok-1");
  assert.equal(fs.statSync("data/tvSets.json").mode & 0o777, 0o600);
  await hangUp();
  await pressSet(STICK, "mute");
  assert.deepEqual(tv.tokens, ["tok-1"]);
  await hangUp();
});

test("says to choose Allow, and the choice counts even after the press gave up", async () => {
  save();
  tv.mode = "wait";
  await assert.rejects(pressSet(STICK, "volumeUp"), /Allow/);
  await assert.rejects(pressSet(STICK, "volumeUp"), /Allow/);
  assert.equal(tv.tokens.length, 1);
  tv.allow();
  await soon(() => saved().token === "tok-1");
  await pressSet(STICK, "volumeUp");
  await soon(() => tv.keys.length === 1);
  await hangUp();
});

test("a TV that said no is asked afresh next time", async () => {
  save({ token: "old" });
  tv.mode = "deny";
  await assert.rejects(pressSet(STICK, "volumeUp"), /refused/);
  assert.equal(saved().token, undefined);
  await hangUp();
});

test("answers the TV's ping", async () => {
  save();
  await pressSet(STICK, "mute");
  tv.socks[0].write(Buffer.from([0x89, 0]));
  await soon(() => tv.keys.includes("pong"));
  await hangUp();
});

test("power wakes a set that is off; volume says it is off", async () => {
  save({ port: 1 });
  await assert.rejects(pressSet(STICK, "volumeUp"), /can't be reached/);
  assert.deepEqual(woken, []);
  await assert.rejects(pressSet(STICK, "power"), /didn't wake/);
  assert.deepEqual(woken, ["70:2a:d5:f7:09:66"]);
});
