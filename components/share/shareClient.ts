// Nearby Share web client: hub calls, SSE, RTCPeerConnection, relay fallback. No React.
import {
  CHUNK, CLOSE_GRACE_MS, CONNECT_TIMEOUT_MS, HIGH_WATER, Incoming, LOW_WATER, MAX_IN_FLIGHT, RELAY_PIECE, Speed,
  cleanFileName, deviceKind, encodeCtl, needsBigFileWarning, newFileId, parseCtl, pendingCopy, closeSequence, relayResumes, serial, sliceRanges,
  type Ctl,
} from "./shareProtocol";

export type Role = "send" | "receive";
export type Peer = { peerId: string; name: string; device: "phone" | "tablet" | "computer"; guest: boolean };
export type RowStatus = "waiting" | "active" | "warn" | "done" | "cancelled" | "failed";
export type FileRow = { id: string; name: string; size: number; dir: "send" | "receive"; status: RowStatus; done: number; speed: number };
export type ShareState = {
  phase: "idle" | "starting" | "ready" | "waiting" | "connected" | "ended";
  role: Role | null;
  self: { peerId: string; name: string; guest: boolean } | null;
  partner: { peerId: string; name: string } | null;
  requests: Peer[];
  relay: boolean;
  notice: string | null;
  /** hello / connection failure: badName, nameTaken, busy, lanOnly, network */
  error: string | null;
  lanUrl: string | null;
};

type Tx = FileRow & {
  mime: string;
  file?: File;
  chunks?: ArrayBuffer[];
  incoming?: Incoming;
  speedMeter: Speed;
  dc?: RTCDataChannel;
  doneSeen?: boolean;
  dcClosed?: boolean;
  stopped?: boolean;
  offered?: boolean;
  relayStarted?: boolean;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const EMPTY: ShareState = { phase: "idle", role: null, self: null, partner: null, requests: [], relay: false, notice: null, error: null, lanUrl: null };

export class ShareClient extends EventTarget {
  state: ShareState = EMPTY;
  peers: Peer[] = [];
  files: FileRow[] = [];

  private es: EventSource | null = null;
  private token = "";
  private pc: RTCPeerConnection | null = null;
  private ctl: RTCDataChannel | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private relaySignals = serial(); // relay-mode signals reach the hub in the order sent
  private txs = new Map<string, Tx>();
  private order: string[] = [];
  private saved = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private dead = false;
  private onHide = () => this.leave();

  // ---- state helpers ----
  private set(p: Partial<ShareState>) {
    this.state = { ...this.state, ...p };
    this.dispatchEvent(new Event("state"));
  }
  private emitFiles() {
    this.files = this.order.map((id) => {
      const t = this.txs.get(id)!;
      return { id, name: t.name, size: t.size, dir: t.dir, status: t.status, done: t.done, speed: t.status === "active" ? t.speedMeter.perSecond() : 0 };
    });
    this.dispatchEvent(new Event("files"));
  }

  private async post(path: string, body: unknown) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  }
  private auth() {
    return { peerId: this.state.self!.peerId, peerToken: this.token };
  }
  private async signal(to: string, type: string, data: unknown = {}) {
    try {
      return (await this.post("/api/share/signal", { ...this.auth(), to, type, data })).status;
    } catch {
      return 0;
    }
  }

  // ---- lifecycle ----
  async start(role: Role, name?: string) {
    this.dead = false;
    this.set({ ...EMPTY, phase: "starting", role });
    let res: Response;
    try {
      const device = deviceKind(matchMedia("(pointer: coarse)").matches, Math.min(screen.width, screen.height));
      res = await this.post("/api/share/hello", { role, name, device });
    } catch {
      return this.set({ phase: "idle", error: "network" });
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return this.set({ phase: "idle", error: body.error ?? "network", lanUrl: body.lanUrl ?? null });
    this.token = body.peerToken;
    this.set({ phase: "ready", self: { peerId: body.peerId, name: body.name, guest: body.guest } });
    const es = new EventSource(`/api/share/events?${new URLSearchParams(this.auth())}`);
    this.es = es;
    es.addEventListener("peers", (e) => {
      this.peers = JSON.parse((e as MessageEvent).data).peers;
      this.dispatchEvent(new Event("peers"));
    });
    es.addEventListener("signal", (e) => {
      const m = JSON.parse((e as MessageEvent).data);
      this.onSignal(m.from, m.type, m.data ?? {}).catch(() => {});
    });
    es.addEventListener("gone", (e) => this.onGone(JSON.parse((e as MessageEvent).data).peerId));
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED && !this.dead) this.fail("network");
    };
    window.addEventListener("pagehide", this.onHide);
    this.tick = setInterval(() => this.files.some((f) => f.status === "active") && this.emitFiles(), 500);
  }

  private fail(error: string) {
    this.teardownPair();
    this.cleanup();
    this.set({ phase: "idle", role: null, self: null, error });
  }

  private cleanup() {
    this.dead = true;
    this.es?.close();
    this.es = null;
    if (this.tick) clearInterval(this.tick);
    window.removeEventListener("pagehide", this.onHide);
    this.peers = [];
    this.dispatchEvent(new Event("peers"));
  }

  /** Leave Nearby Share altogether. */
  leave() {
    if (this.state.self && !this.dead) {
      const b = new Blob([JSON.stringify(this.auth())], { type: "application/json" });
      if (!navigator.sendBeacon?.("/api/share/bye", b)) this.post("/api/share/bye", this.auth()).catch(() => {});
    }
    this.teardownPair();
    this.cleanup();
    this.set({ ...EMPTY });
  }

  /** End the connection (or a pending request) but stay visible. */
  async close() {
    const p = this.state.partner;
    const connected = this.state.phase === "connected";
    const pc = this.pc;
    this.pc = null; // kept open until bye is through, so the close message gets out first
    const done = closeSequence({
      sendClose: () => (p && connected ? this.sendCtl({ t: "close" }) : undefined),
      bye: () => (p ? this.signal(p.peerId, "bye") : undefined),
      closePc: () => { try { pc?.close(); } catch {} },
    });
    this.endPair(null);
    await done;
  }

  private endPair(notice: string | null) {
    this.teardownPair();
    this.set({ phase: "ready", partner: null, requests: [], relay: false, notice });
  }

  private teardownPair() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const t of this.txs.values()) {
      t.stopped = true;
      t.chunks = undefined;
      if (t.status === "active" || t.status === "waiting" || t.status === "warn") t.status = "cancelled";
      try { t.dc?.close(); } catch {}
    }
    this.emitFiles();
    this.ctl = null;
    try { this.pc?.close(); } catch {}
    this.pc = null;
    this.pendingIce = [];
    this.relaySignals = serial();
    this.emitFiles(); // the final rows stay on screen until the next pairing
  }

  private resetFiles() {
    this.txs = new Map();
    this.order = [];
    this.saved = new Set();
    this.emitFiles();
  }

  // ---- hub events ----
  private onGone(id: string) {
    const s = this.state;
    if (s.partner?.peerId === id) {
      const n = s.partner.name;
      for (const t of this.txs.values()) if (t.status === "active" || t.status === "waiting") t.status = "failed";
      this.endPair(`${n} left`);
    } else if (s.requests.some((r) => r.peerId === id)) {
      this.set({ requests: s.requests.filter((r) => r.peerId !== id) });
    }
  }

  private async onSignal(from: string, type: string, data: any) {
    const s = this.state;
    if (type === "request" && s.role === "receive") {
      if (!s.requests.some((r) => r.peerId === from)) this.set({ requests: [...s.requests, { peerId: from, name: data.name, device: data.device, guest: !!data.guest }] });
    } else if (type === "bye") {
      if (s.partner?.peerId === from) {
        const n = s.partner.name;
        this.endPair(`${n} closed the connection`);
      } else this.set({ requests: s.requests.filter((r) => r.peerId !== from) });
    } else if (type === "decline" && s.partner?.peerId === from) {
      this.endPair(pendingCopy(s.partner.name, data.reason === "busy" || data.reason === "timeout" ? data.reason : "declined"));
    } else if (type === "accept" && s.role === "send" && s.partner?.peerId === from) {
      this.set({ phase: "connected", notice: null });
      await this.openAsSender(from);
    } else if (s.partner?.peerId !== from) {
      return;
    } else if (type === "offer") {
      await this.openAsReceiver(from, data.sdp);
    } else if (type === "answer") {
      await this.pc?.setRemoteDescription({ type: "answer", sdp: data.sdp });
      await this.flushIce();
    } else if (type === "ice") {
      const c: RTCIceCandidateInit = { candidate: data.candidate, sdpMid: data.sdpMid, sdpMLineIndex: data.sdpMLineIndex };
      if (this.pc?.remoteDescription) await this.pc.addIceCandidate(c).catch(() => {});
      else this.pendingIce.push(c);
    } else if (type === "relay") {
      this.goRelay(false);
    } else if (type === "ctl") {
      const m = parseCtl(JSON.stringify(data));
      if (m) this.onCtl(m);
    }
  }

  private async flushIce() {
    const q = this.pendingIce;
    this.pendingIce = [];
    for (const c of q) await this.pc?.addIceCandidate(c).catch(() => {});
  }

  // ---- user actions ----
  async request(peerId: string) {
    const peer = this.peers.find((p) => p.peerId === peerId);
    if (!peer || this.state.phase !== "ready") return;
    this.resetFiles();
    this.set({ phase: "waiting", partner: { peerId, name: peer.name }, notice: null });
    const code = await this.signal(peerId, "request");
    if (code === 409) this.endPair(pendingCopy(peer.name, "busy"));
    else if (code === 404) this.endPair(`${peer.name} left`);
    else if (code !== 200) this.endPair(pendingCopy(peer.name, "declined"));
  }

  async answer(from: string, accept: boolean) {
    const r = this.state.requests.find((x) => x.peerId === from);
    if (!r) return;
    if (!accept) {
      this.set({ requests: this.state.requests.filter((x) => x.peerId !== from) });
      await this.signal(from, "decline", { reason: "declined" });
      return;
    }
    // pair first: the sender's offer can arrive before this POST returns
    this.resetFiles();
    this.set({ phase: "connected", partner: { peerId: from, name: r.name }, requests: [], notice: null });
    if ((await this.signal(from, "accept")) !== 200) this.endPair(null);
  }

  addFiles(files: File[]) {
    if (this.state.phase !== "connected" || this.state.role !== "send") return;
    for (const file of files) {
      const id = newFileId();
      this.txs.set(id, { id, name: file.name, size: file.size, dir: "send", status: "waiting", done: 0, speed: 0, mime: file.type || "application/octet-stream", file, speedMeter: new Speed(Date.now) });
      this.order.push(id);
    }
    this.emitFiles();
    this.pump();
  }

  cancel(id: string) {
    const t = this.txs.get(id);
    if (!t || t.status === "done" || t.status === "cancelled" || t.status === "failed") return;
    t.stopped = true;
    t.status = "cancelled";
    t.chunks = undefined;
    try { t.dc?.close(); } catch {}
    if (t.offered || t.dir === "receive") this.sendCtl({ t: "cancel", id });
    this.emitFiles();
    this.pump();
  }

  /** Receiver's answer to the large-file warning. */
  resolveBig(id: string, ok: boolean) {
    const t = this.txs.get(id);
    if (!t || t.status !== "warn") return;
    if (ok) this.acceptFile(t);
    else this.cancel(id);
  }

  // ---- connection setup ----
  private newPc(to: string) {
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    pc.onicecandidate = (e) => {
      if (e.candidate?.candidate) this.signal(to, "ice", { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex });
    };
    return pc;
  }

  private bindCtl(ch: RTCDataChannel) {
    this.ctl = ch;
    ch.onmessage = (e) => {
      if (this.ctl !== ch) return; // we already closed this pairing
      const m = typeof e.data === "string" ? parseCtl(e.data) : null;
      if (m) this.onCtl(m);
    };
    ch.onopen = () => {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.pump();
    };
    ch.onclose = () => {
      // closed under us (not by close() or the relay switch): the partner is gone,
      // unless their close / bye is still on its way
      if (this.ctl !== ch) return;
      setTimeout(() => {
        if (this.ctl !== ch || this.state.phase !== "connected") return;
        const n = this.state.partner?.name ?? "";
        for (const t of this.txs.values()) if (t.status === "active" || t.status === "waiting") t.status = "failed";
        this.endPair(`${n} left`);
      }, CLOSE_GRACE_MS);
    };
  }

  private async openAsSender(to: string) {
    const pc = this.newPc(to);
    this.bindCtl(pc.createDataChannel("ctl", { ordered: true }));
    this.timer = setTimeout(() => {
      if (this.ctl?.readyState !== "open") this.goRelay(true);
    }, CONNECT_TIMEOUT_MS);
    await pc.setLocalDescription(await pc.createOffer());
    await this.signal(to, "offer", { sdp: pc.localDescription!.sdp });
  }

  private async openAsReceiver(from: string, sdp: string) {
    const pc = this.newPc(from);
    pc.ondatachannel = (e) => {
      const ch = e.channel;
      ch.binaryType = "arraybuffer";
      if (ch.label === "ctl") return this.bindCtl(ch);
      const t = this.txs.get(ch.label.replace(/^f:/, ""));
      if (t) this.bindData(t, ch);
    };
    await pc.setRemoteDescription({ type: "offer", sdp });
    await this.flushIce();
    await pc.setLocalDescription(await pc.createAnswer());
    await this.signal(from, "answer", { sdp: pc.localDescription!.sdp });
  }

  private goRelay(initiator: boolean) {
    if (this.state.relay) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ch = this.ctl;
    this.ctl = null;
    try { ch?.close(); } catch {}
    try { this.pc?.close(); } catch {}
    this.pc = null;
    this.set({ relay: true });
    const to = this.state.partner!.peerId;
    // queued offers line up behind the relay signal, so the receiver switches first
    if (initiator) this.relaySignals(() => this.signal(to, "relay"));
    else for (const t of relayResumes([...this.txs.values()])) this.acceptFile(t);
    this.pump();
  }

  private ready() {
    return this.state.phase === "connected" && (this.state.relay || this.ctl?.readyState === "open");
  }

  private sendCtl(m: Ctl): Promise<unknown> | undefined {
    if (this.state.relay) {
      const p = this.state.partner;
      if (p) return this.relaySignals(() => this.signal(p.peerId, "ctl", m));
    } else if (this.ctl?.readyState === "open") this.ctl.send(encodeCtl(m));
  }

  // ---- control messages ----
  private onCtl(m: Ctl) {
    if (m.t === "close") {
      const n = this.state.partner?.name ?? "";
      return this.endPair(`${n} closed the connection`);
    }
    if (m.t === "offer") return this.onOffer(m);
    const t = this.txs.get(m.id);
    if (!t) return;
    if (m.t === "accept" && t.dir === "send") this.startSending(t);
    else if (m.t === "received" && t.dir === "send") this.finishRow(t, "done");
    else if (m.t === "cancel") {
      t.stopped = true;
      t.chunks = undefined;
      try { t.dc?.close(); } catch {}
      if (t.status !== "done") t.status = "cancelled";
      this.emitFiles();
      this.pump();
    } else if (m.t === "done" && t.dir === "receive") {
      t.doneSeen = true;
      this.tryFinish(t);
    }
  }

  private finishRow(t: Tx, status: RowStatus) {
    if (t.status === "done" || t.status === "cancelled") return;
    t.status = status;
    if (status === "done") t.done = t.size;
    this.emitFiles();
    this.pump();
  }

  // ---- sending ----
  private pump() {
    if (this.state.role !== "send" || !this.ready()) return;
    let inFlight = [...this.txs.values()].filter((t) => t.dir === "send" && t.offered && (t.status === "waiting" || t.status === "active")).length;
    for (const id of this.order) {
      if (inFlight >= MAX_IN_FLIGHT) break;
      const t = this.txs.get(id)!;
      if (t.dir !== "send" || t.offered || t.status !== "waiting") continue;
      t.offered = true;
      inFlight++;
      this.sendCtl({ t: "offer", id, name: t.name.slice(0, 255), size: t.size, mime: t.mime });
    }
  }

  private startSending(t: Tx) {
    if (t.status !== "waiting") return;
    t.status = "active";
    this.emitFiles();
    (this.state.relay ? this.sendRelay(t) : this.sendDirect(t)).catch(() => {
      if (!t.stopped && t.status === "active") {
        t.status = "failed";
        this.sendCtl({ t: "cancel", id: t.id });
        this.emitFiles();
        this.pump();
      }
    });
  }

  private async sendDirect(t: Tx) {
    const dc = this.pc!.createDataChannel(`f:${t.id}`, { ordered: true });
    t.dc = dc;
    dc.bufferedAmountLowThreshold = LOW_WATER;
    await new Promise<void>((res, rej) => {
      dc.onopen = () => res();
      dc.onclose = () => rej(new Error("closed"));
    });
    let sent = 0;
    for (const [a, b] of sliceRanges(t.size, RELAY_PIECE)) {
      const buf = await t.file!.slice(a, b).arrayBuffer();
      for (const [x, y] of sliceRanges(buf.byteLength, CHUNK)) {
        if (t.stopped) return;
        if (dc.bufferedAmount > HIGH_WATER) {
          await new Promise<void>((res) => {
            const off = () => { dc.removeEventListener("bufferedamountlow", off); dc.removeEventListener("close", off); res(); };
            dc.addEventListener("bufferedamountlow", off);
            dc.addEventListener("close", off);
          });
        }
        if (dc.readyState !== "open") throw new Error("closed");
        dc.send(new Uint8Array(buf, x, y - x));
        sent += y - x;
        t.speedMeter.add(y - x);
        t.done = Math.max(0, sent - dc.bufferedAmount);
      }
    }
    if (t.stopped) return;
    this.sendCtl({ t: "done", id: t.id });
    dc.close();
  }

  private async sendRelay(t: Tx) {
    const to = this.state.partner!.peerId;
    let seq = 0;
    for (const [a, b] of sliceRanges(t.size, RELAY_PIECE)) {
      const body = await t.file!.slice(a, b).arrayBuffer();
      for (;;) {
        if (t.stopped) return;
        const q = new URLSearchParams({ ...this.auth(), to, file: t.id, seq: String(seq) });
        let r: Response | null = null;
        try { r = await fetch(`/api/share/relay?${q}`, { method: "PUT", body }); } catch {}
        if (r?.ok) break;
        if (r && (r.status === 409 || r.status === 410 || r.status === 403 || r.status === 413 || r.status === 400)) {
          // 409: the piece landed but the answer was lost
          const j = await r.json().catch(() => ({}));
          if (r.status === 409 && j.expected === seq + 1) break;
          throw new Error("relay");
        }
        await sleep(r?.status === 429 || r?.status === 503 ? 1000 : 500); // full / busy / network: retry
      }
      seq++;
      t.speedMeter.add(b - a);
      t.done = b;
    }
    if (!t.stopped) this.sendCtl({ t: "done", id: t.id });
  }

  // ---- receiving ----
  private onOffer(m: Extract<Ctl, { t: "offer" }>) {
    if (this.state.role !== "receive" || this.txs.has(m.id)) return;
    const name = cleanFileName(m.name, this.saved);
    this.saved.add(name);
    const t: Tx = { id: m.id, name, size: m.size, dir: "receive", status: "waiting", done: 0, speed: 0, mime: m.mime, speedMeter: new Speed(Date.now) };
    this.txs.set(m.id, t);
    this.order.push(m.id);
    if (needsBigFileWarning(m.size)) t.status = "warn";
    else this.acceptFile(t);
    this.emitFiles();
  }

  private acceptFile(t: Tx) {
    t.status = "active";
    t.chunks = [];
    t.done = 0;
    t.incoming = new Incoming(t.size);
    this.sendCtl({ t: "accept", id: t.id });
    if (this.state.relay) {
      t.relayStarted = true;
      this.receiveRelay(t).catch(() => this.failRecv(t));
    }
    this.emitFiles();
  }

  private bindData(t: Tx, ch: RTCDataChannel) {
    t.dc = ch;
    ch.onmessage = (e) => this.onBytes(t, e.data as ArrayBuffer);
    ch.onclose = () => {
      t.dcClosed = true;
      this.tryFinish(t);
    };
  }

  private onBytes(t: Tx, buf: ArrayBuffer) {
    if (t.status !== "active" || !t.chunks) return;
    if (t.incoming!.add(buf.byteLength) === "over") return this.failRecv(t);
    t.chunks.push(buf);
    t.done += buf.byteLength;
    t.speedMeter.add(buf.byteLength);
    this.tryFinish(t);
  }

  private tryFinish(t: Tx) {
    if (t.status !== "active" || !t.chunks) return;
    const full = t.incoming!.finish() === "ok";
    if (full && (t.doneSeen || this.state.relay)) return this.saveFile(t);
    if (t.doneSeen && t.dcClosed && !full) this.failRecv(t);
  }

  private failRecv(t: Tx) {
    if (t.status !== "active") return;
    t.stopped = true;
    t.chunks = undefined; // a partial file is never saved
    t.status = "failed";
    this.sendCtl({ t: "cancel", id: t.id });
    this.emitFiles();
  }

  private saveFile(t: Tx) {
    const blob = new Blob(t.chunks!, { type: t.mime });
    t.chunks = undefined;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = t.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    this.sendCtl({ t: "received", id: t.id });
    this.finishRow(t, "done");
  }

  private async receiveRelay(t: Tx) {
    const from = this.state.partner!.peerId;
    let seq = 0;
    while (!t.stopped && t.status === "active") {
      const q = new URLSearchParams({ ...this.auth(), from, file: t.id, seq: String(seq) });
      let r: Response | null = null;
      let buf: ArrayBuffer | null = null;
      try {
        r = await fetch(`/api/share/relay?${q}`);
        if (r.status === 200) buf = await r.arrayBuffer();
      } catch {}
      if (buf) {
        this.onBytes(t, buf);
        seq++;
        continue;
      }
      if (r && r.status !== 200 && r.status !== 204 && r.status !== 429) throw new Error("relay");
      // lost request or body: ask for the same seq again (the hub keeps it until a higher seq is asked)
      if (r?.status !== 204) await sleep(r?.status === 429 ? 1000 : 500);
    }
  }
}
