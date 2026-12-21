import test from "node:test";
import assert from "node:assert/strict";
import { SharePresence } from "../lib/sharePresence.ts";
import { shareRelay } from "../lib/shareRelay.ts";

function setup() {
  let t = 1000;
  const p = new SharePresence({ now: () => t });
  const logs = {};
  const join = (key, role, name, opts = {}) => {
    const r = p.hello({ role, name, device: opts.device ?? "phone", guest: !!opts.guest, ip: opts.ip ?? null });
    logs[key] = [];
    if (opts.attach !== false) p.attach(r.peerId, (e) => logs[key].push(e));
    return r;
  };
  const last = (key, event) => logs[key].filter((e) => e.event === event).at(-1);
  const signals = (key) => logs[key].filter((e) => e.event === "signal").map((e) => e.data);
  return { p, logs, join, last, signals, advance: (ms) => (t += ms) };
}

test("hello and peers", () => {
  const { join, last } = setup();
  const r1 = join("r1", "receive", "Zed");
  const r2 = join("r2", "receive", "Amy");
  assert.deepEqual(last("r1", "peers").data, { peers: [{ peerId: r2.peerId, name: "Amy", device: "phone", guest: false }] });
  join("s", "send", "Bob");
  assert.deepEqual(last("s", "peers").data.peers.map((x) => x.peerId), [r2.peerId, r1.peerId]);
  assert.deepEqual(last("r2", "peers").data.peers.map((x) => x.peerId), [r1.peerId]);
});

test("two senders, one receiver; request data comes from the hub", () => {
  const { p, join, signals } = setup();
  const r = join("r", "receive", "Rin");
  const a = join("a", "send", "Ann", { device: "computer" });
  const b = join("b", "send", "Ben (guest)", { guest: true });
  assert.deepEqual(p.signal(a.peerId, { to: r.peerId, type: "request", data: { name: "admin" } }, null), { ok: true });
  assert.deepEqual(p.signal(b.peerId, { to: r.peerId, type: "request" }, null), { ok: true });
  assert.deepEqual(signals("r"), [
    { from: a.peerId, type: "request", data: { name: "Ann", device: "computer", guest: false } },
    { from: b.peerId, type: "request", data: { name: "Ben (guest)", device: "phone", guest: true } },
  ]);
  assert.deepEqual(p.signal(r.peerId, { to: a.peerId, type: "accept" }, null), { ok: true });
  assert.deepEqual(signals("a").at(-1), { from: r.peerId, type: "accept", data: {} });
  assert.deepEqual(signals("b").at(-1), { from: r.peerId, type: "decline", data: { reason: "busy" } });
  assert.deepEqual(signals("r").at(-1), { from: b.peerId, type: "bye", data: {} });
  assert.deepEqual(p.pairOf(a.peerId), { sender: a.peerId, receiver: r.peerId, relay: false });
  assert.deepEqual(p.signal(b.peerId, { to: r.peerId, type: "request" }, null), { error: "busy", status: 409 });
});

test("rules", () => {
  const { p, join } = setup();
  const r = join("r", "receive", "Rin");
  const a = join("a", "send", "Ann");
  const b = join("b", "send", "Ben");
  assert.deepEqual(p.signal(a.peerId, { to: b.peerId, type: "request" }, null), { error: "notReceiver", status: 403 });
  assert.deepEqual(p.signal(a.peerId, { to: r.peerId, type: "offer", data: { sdp: "x" } }, null), { error: "notPaired", status: 403 });
  assert.deepEqual(p.signal(r.peerId, { to: a.peerId, type: "accept" }, null), { error: "notPaired", status: 403 });
  assert.deepEqual(p.signal(a.peerId, { to: r.peerId, type: "x" }, null), { error: "badSignal", status: 400 });
  assert.deepEqual(p.signal(a.peerId, { to: r.peerId, type: "request", data: { s: "a".repeat(70000) } }, null), { error: "badSignal", status: 400 });
  assert.deepEqual(p.signal(a.peerId, { to: "nobody", type: "request" }, null), { error: "gone", status: 404 });
});

test("request timeout", () => {
  const { p, join, signals, advance } = setup();
  const r = join("r", "receive", "Rin");
  const a = join("a", "send", "Ann");
  p.signal(a.peerId, { to: r.peerId, type: "request" }, null);
  advance(60_000);
  p.sweep();
  assert.deepEqual(signals("a").at(-1), { from: r.peerId, type: "decline", data: { reason: "timeout" } });
  assert.deepEqual(signals("r").at(-1), { from: a.peerId, type: "bye", data: {} });
  assert.deepEqual(p.signal(r.peerId, { to: a.peerId, type: "accept" }, null), { error: "notPaired", status: 403 });
});

test("expiry sends gone", () => {
  const { p, join, last, advance } = setup();
  const r = join("r", "receive", "Rin");
  const a = join("a", "send", "Ann");
  const o = join("o", "send", "Oli");
  p.signal(a.peerId, { to: r.peerId, type: "request" }, null);
  p.signal(r.peerId, { to: a.peerId, type: "accept" }, null);
  p.detach(r.peerId);
  advance(29_000);
  p.sweep();
  assert.ok(p.auth(r.peerId, r.peerToken));
  advance(2_000);
  p.sweep();
  assert.deepEqual(last("a", "gone").data, { peerId: r.peerId });
  assert.deepEqual(last("o", "gone").data, { peerId: r.peerId });
  assert.deepEqual(last("o", "peers").data, { peers: [] });
  assert.equal(p.pairOf(a.peerId), null);
  assert.equal(p.auth(r.peerId, r.peerToken), null);
  const n = join("n", "send", "New", { attach: false });
  advance(30_000);
  p.sweep();
  assert.equal(p.auth(n.peerId, n.peerToken), null);
});

test("a reconnect inside 30 s keeps the peer; a second stream replaces the first", () => {
  const { p, join, advance } = setup();
  const r = join("r", "receive", "Rin");
  let closed = 0;
  const detach1 = p.attach(r.peerId, () => {}, () => closed++);
  p.attach(r.peerId, () => {});
  assert.equal(closed, 1);
  detach1();
  advance(31_000);
  p.sweep();
  assert.ok(p.auth(r.peerId, r.peerToken));
});

test("injection", () => {
  const { p, join, signals } = setup();
  const r = join("r", "receive", "Rin");
  const a = join("a", "send", "Ann");
  p.signal(a.peerId, { to: r.peerId, type: "request" }, null);
  p.signal(r.peerId, { to: a.peerId, type: "accept" }, null);
  const cand = "candidate:1 1 udp 2122260223 abc.local 54400 typ host";
  const sdp = `v=0\r\na=${cand}\r\n`;
  p.signal(a.peerId, { to: r.peerId, type: "offer", data: { sdp } }, "192.168.68.40");
  const copy = cand.replace("abc.local", "192.168.68.40");
  assert.deepEqual(signals("r").at(-1), { from: a.peerId, type: "offer", data: { sdp: `v=0\r\na=${cand}\r\na=${copy}\r\n` } });
  const before = signals("r").length;
  p.signal(a.peerId, { to: r.peerId, type: "ice", data: { candidate: cand, sdpMid: "0", sdpMLineIndex: 0 } }, "192.168.68.40");
  assert.deepEqual(signals("r").slice(before), [
    { from: a.peerId, type: "ice", data: { candidate: cand, sdpMid: "0", sdpMLineIndex: 0 } },
    { from: a.peerId, type: "ice", data: { candidate: copy, sdpMid: "0", sdpMLineIndex: 0 } },
  ]);
  const n = signals("r").length;
  p.signal(a.peerId, { to: r.peerId, type: "offer", data: { sdp } }, null);
  p.signal(a.peerId, { to: r.peerId, type: "ice", data: { candidate: cand, sdpMid: "0", sdpMLineIndex: 0 } }, null);
  assert.deepEqual(signals("r").slice(n).map((s) => s.data.sdp ?? s.data.candidate), [sdp, cand]);
});

test("limits", () => {
  const { p } = setup();
  const hello = (ip) => p.hello({ role: "send", name: "x", device: "phone", guest: false, ip });
  for (let i = 0; i < 8; i++) assert.ok(hello("192.168.68.9").peerId);
  assert.deepEqual(hello("192.168.68.9"), { error: "busy" });
  for (let i = 0; i < 56; i++) assert.ok(hello(`192.168.69.${i}`).peerId);
  assert.deepEqual(hello("192.168.70.1"), { error: "busy" });
});

test("auth", () => {
  const { p, join } = setup();
  const r = join("r", "receive", "Rin");
  assert.equal(p.auth(r.peerId, r.peerToken).name, "Rin");
  assert.equal(p.auth(r.peerId, "x".repeat(r.peerToken.length)), null);
  assert.equal(p.auth(r.peerId, "short"), null);
  assert.equal(r.peerId.length, 16);
  assert.equal(r.peerToken.length, 32);
});

test("relay mode and bye", () => {
  const { p, join, signals } = setup();
  const r = join("r", "receive", "Rin");
  const a = join("a", "send", "Ann");
  p.signal(a.peerId, { to: r.peerId, type: "request" }, null);
  p.signal(r.peerId, { to: a.peerId, type: "accept" }, null);
  p.signal(a.peerId, { to: r.peerId, type: "relay", data: {} }, null);
  assert.equal(p.pairOf(r.peerId).relay, true);
  p.signal(r.peerId, { to: a.peerId, type: "bye", data: {} }, null);
  assert.deepEqual(signals("a").at(-1), { from: r.peerId, type: "bye", data: {} });
  assert.equal(p.pairOf(a.peerId), null);
});

test("relay: received frees the file, junk cancel ids are ignored, re-pairing relays again", async () => {
  const { p, join } = setup();
  const r = join("r", "receive", "Rin");
  const a = join("a", "send", "Ann");
  const pairUp = () => {
    p.signal(a.peerId, { to: r.peerId, type: "request" }, null);
    p.signal(r.peerId, { to: a.peerId, type: "accept" }, null);
    p.signal(a.peerId, { to: r.peerId, type: "relay", data: {} }, null);
  };
  const key = `${a.peerId}>${r.peerId}`;
  const relay = shareRelay();
  pairUp();
  assert.deepEqual(await relay.put(key, "file00000001", 0, new Uint8Array([1])), { ok: true });
  p.signal(r.peerId, { to: a.peerId, type: "ctl", data: { t: "received", id: "file00000001" } }, null);
  assert.equal(relay["files"].has(`${key}|file00000001`), false);
  p.signal(a.peerId, { to: r.peerId, type: "ctl", data: { t: "cancel", id: "y".repeat(60000) } }, null);
  assert.equal(relay["cancelled"].get(key)?.has("y".repeat(60000)) ?? false, false);
  p.signal(r.peerId, { to: a.peerId, type: "bye", data: {} }, null);
  pairUp();
  assert.deepEqual(await relay.put(key, "file00000002", 0, new Uint8Array([2])), { ok: true });
  p.signal(r.peerId, { to: a.peerId, type: "bye", data: {} }, null);
});
