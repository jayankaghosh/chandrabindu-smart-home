// Nearby Share signalling: who is around, who asked whom, and the messages between a
// paired sender and receiver. All in memory in the one Next process.
import crypto from "node:crypto";
import { injectLanCandidates, lanCandidateCopy } from "./shareSdp.ts";
import { shareRelay } from "./shareRelay.ts";

export type ShareRole = "send" | "receive";
export type ShareDevice = "phone" | "tablet" | "computer";
export type PeerInfo = { peerId: string; name: string; device: ShareDevice; guest: boolean };
export type ShareEvent = { event: "peers" | "signal" | "gone"; data: unknown };
export type SignalResult =
  | { ok: true }
  | { error: "gone" | "badSignal" | "notReceiver" | "notPaired" | "busy"; status: number };

type Send = (e: ShareEvent) => void;
type Peer = {
  info: PeerInfo;
  role: ShareRole;
  token: string;
  ip: string | null;
  send?: Send;
  close?: () => void;
  closedAt?: number;
  helloAt: number;
};
type Pair = { sender: string; receiver: string; relay: boolean };

const LIFETIME_MS = 30_000;
const REQUEST_MS = 60_000;
const MAX_PEERS = 64;
const MAX_PER_IP = 8;
const MAX_DATA = 65536;
const TYPES = new Set(["request", "accept", "decline", "offer", "answer", "ice", "relay", "ctl", "bye"]);

const id = (bytes: number) => crypto.randomBytes(bytes).toString("base64url");
const pairKey = (p: Pair) => `${p.sender}>${p.receiver}`;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export class SharePresence {
  private now: () => number;
  private peers = new Map<string, Peer>();
  private pending = new Map<string, Map<string, number>>();
  private pairs = new Map<string, Pair>();

  constructor(opts: { now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
  }

  hello(p: { role: ShareRole; name: string; device: ShareDevice; guest: boolean; ip: string | null }):
    | { peerId: string; peerToken: string }
    | { error: "busy" } {
    if (this.peers.size >= MAX_PEERS) return { error: "busy" };
    if (p.ip && [...this.peers.values()].filter((x) => x.ip === p.ip).length >= MAX_PER_IP) return { error: "busy" };
    const peerId = id(12);
    const peerToken = id(24);
    this.peers.set(peerId, {
      info: { peerId, name: p.name, device: p.device, guest: p.guest },
      role: p.role,
      token: peerToken,
      ip: p.ip,
      helloAt: this.now(),
    });
    if (p.role === "receive") this.broadcastPeers();
    return { peerId, peerToken };
  }

  auth(peerId: string, peerToken: string): PeerInfo | null {
    const peer = typeof peerId === "string" ? this.peers.get(peerId) : undefined;
    if (!peer || typeof peerToken !== "string") return null;
    const a = Buffer.from(peerToken);
    const b = Buffer.from(peer.token);
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? peer.info : null;
  }

  /** `close` is called when a newer stream for the same peer replaces this one, or the peer is removed. */
  attach(peerId: string, send: Send, close?: () => void): () => void {
    const peer = this.peers.get(peerId);
    if (!peer) return () => {};
    const old = peer.close;
    peer.send = send;
    peer.close = close;
    peer.closedAt = undefined;
    old?.();
    send({ event: "peers", data: { peers: this.receiversFor(peerId) } });
    return () => {
      if (peer.send === send) this.detach(peerId);
    };
  }

  detach(peerId: string) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    peer.send = undefined;
    peer.close = undefined;
    peer.closedAt = this.now();
  }

  signal(from: string, m: { to: string; type: string; data?: unknown }, ip: string | null): SignalResult {
    if (!TYPES.has(m.type)) return { error: "badSignal", status: 400 };
    if (m.data !== undefined && !isObject(m.data)) return { error: "badSignal", status: 400 };
    const data = (m.data ?? {}) as Record<string, unknown>;
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_DATA) return { error: "badSignal", status: 400 };
    const me = this.peers.get(from);
    const to = this.peers.get(m.to);
    if (!me) return { error: "gone", status: 404 };
    if (!to) return { error: "gone", status: 404 };

    switch (m.type) {
      case "request": {
        if (me.role !== "send" || to.role !== "receive") return { error: "notReceiver", status: 403 };
        // A paired sender asking someone else would leave two pairings pointing at it.
        if (this.pairs.has(m.to) || this.pairs.has(from)) return { error: "busy", status: 409 };
        if (!this.pending.has(m.to)) this.pending.set(m.to, new Map());
        this.pending.get(m.to)!.set(from, this.now());
        const { name, device, guest } = me.info;
        this.deliver(m.to, from, "request", { name, device, guest });
        return { ok: true };
      }
      case "accept":
      case "decline": {
        const mine = this.pending.get(from);
        if (me.role !== "receive" || !mine?.has(m.to)) return { error: "notPaired", status: 403 };
        mine.delete(m.to);
        if (m.type === "decline") {
          this.deliver(m.to, from, "decline", { reason: "declined" });
          return { ok: true };
        }
        const pair: Pair = { sender: m.to, receiver: from, relay: false };
        this.pairs.set(m.to, pair);
        this.pairs.set(from, pair);
        this.deliver(m.to, from, "accept", {});
        for (const other of mine.keys()) {
          this.deliver(other, from, "decline", { reason: "busy" });
          this.deliver(from, other, "bye", {});
        }
        this.pending.delete(from);
        // The sender's requests to other receivers are void now.
        for (const [receiver, senders] of this.pending) {
          if (senders.delete(m.to)) this.deliver(receiver, m.to, "bye", {});
        }
        return { ok: true };
      }
      case "bye": {
        const pair = this.pairs.get(from);
        if (pair && (pair.sender === m.to || pair.receiver === m.to)) {
          this.unpair(pair);
        } else if (this.pending.get(m.to)?.delete(from) || this.pending.get(from)?.delete(m.to)) {
          // request withdrawn
        } else {
          return { error: "notPaired", status: 403 };
        }
        this.deliver(m.to, from, "bye", {});
        return { ok: true };
      }
      default: {
        const pair = this.pairs.get(from);
        if (!pair || (pair.sender !== m.to && pair.receiver !== m.to)) return { error: "notPaired", status: 403 };
        if (m.type === "relay") pair.relay = true;
        // A finished file is freed like a cancelled one; drop() ignores ids that aren't file ids.
        if (m.type === "ctl" && (data.t === "cancel" || data.t === "received") && typeof data.id === "string") shareRelay().drop(pairKey(pair), data.id);
        if (m.type === "ctl" && data.t === "close") shareRelay().drop(pairKey(pair));
        if (ip && (m.type === "offer" || m.type === "answer") && typeof data.sdp === "string") {
          this.deliver(m.to, from, m.type, { ...data, sdp: injectLanCandidates(data.sdp, ip) });
          return { ok: true };
        }
        this.deliver(m.to, from, m.type, data);
        const copy = ip && m.type === "ice" && typeof data.candidate === "string" ? lanCandidateCopy(data.candidate, ip) : null;
        if (copy) this.deliver(m.to, from, "ice", { ...data, candidate: copy });
        return { ok: true };
      }
    }
  }

  bye(peerId: string) {
    this.remove(peerId);
  }

  sweep() {
    const now = this.now();
    for (const [peerId, peer] of this.peers) {
      if (!peer.send && now - (peer.closedAt ?? peer.helloAt) >= LIFETIME_MS) this.remove(peerId);
    }
    for (const [receiver, senders] of this.pending) {
      for (const [sender, at] of senders) {
        if (now - at < REQUEST_MS) continue;
        senders.delete(sender);
        this.deliver(sender, receiver, "decline", { reason: "timeout" });
        this.deliver(receiver, sender, "bye", {});
      }
      if (!senders.size) this.pending.delete(receiver);
    }
  }

  pairOf(peerId: string): Pair | null {
    return this.pairs.get(peerId) ?? null;
  }

  private remove(peerId: string) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    const pair = this.pairs.get(peerId);
    if (pair) this.unpair(pair);
    this.pending.delete(peerId);
    for (const senders of this.pending.values()) senders.delete(peerId);
    for (const p of this.peers.values()) p.send?.({ event: "gone", data: { peerId } });
    if (peer.role === "receive") this.broadcastPeers();
    peer.close?.();
  }

  private unpair(pair: Pair) {
    this.pairs.delete(pair.sender);
    this.pairs.delete(pair.receiver);
    shareRelay().drop(pairKey(pair));
  }

  private deliver(to: string, from: string, type: string, data: unknown) {
    this.peers.get(to)?.send?.({ event: "signal", data: { from, type, data } });
  }

  private receiversFor(peerId: string): PeerInfo[] {
    return [...this.peers.values()]
      .filter((p) => p.role === "receive" && p.info.peerId !== peerId)
      .map((p) => p.info)
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.peerId < b.peerId ? -1 : 1));
  }

  private broadcastPeers() {
    for (const [peerId, p] of this.peers) p.send?.({ event: "peers", data: { peers: this.receiversFor(peerId) } });
  }
}

export function sharePresence(): SharePresence {
  const g = globalThis as unknown as { __share?: { presence?: SharePresence } };
  g.__share ??= {};
  if (!g.__share.presence) {
    const p = new SharePresence();
    setInterval(() => p.sweep(), 5_000).unref();
    g.__share.presence = p;
  }
  return g.__share.presence;
}
