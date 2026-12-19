// One persistent, self-healing LAN connection to a single Tuya device — the
// gateway holds exactly one of these per device so it is the sole local client.
//
// Responsibilities:
//   • connect with version detection (verified by a real get()), reconnect w/ backoff
//   • keep a live status cache (code -> value), updated from every packet
//   • emit "change" events on proactive dp-refresh (the automation signal)
//   • serve get()/set() over the SAME socket (serialized) so nothing else needs
//     to open a competing connection
//   • always disconnect cleanly (never leak a socket that would wedge the device)

const TuyAPI = require("tuyapi");
const EventEmitter = require("events");
const { READING_CODES } = require("./readings");

const CONNECT_TIMEOUT_MS = 8000;
const OP_TIMEOUT_MS = 6000;
const RETRY_MS = 4000;
// Plugs only re-measure power/voltage/current when asked, so ask on a timer:
// every 5 s normally, every second while someone has the readings popup open.
const READING_TICK_MS = 1000;
const READING_SLOW_MS = 5000;
const READING_WATCH_MS = 6000; // one "watch" from a popup keeps the fast pace this long
// The mains plug answers about every 2 s but now and then ignores a request, so it is asked
// again after MAINS_ASK_MS. After SILENT_MS with no answer the socket is dropped and opened again
// at once. Its Wi-Fi is weak and it can be out of reach for half a minute with the power on, so
// only a plug that can't be reconnected for MIN_CUT_MS since its last answer is a cut; shorter
// gaps are never recorded, and a cut shows about a minute after the power goes.
const SILENT_MS = 6500;
const MAINS_ASK_MS = 2000;
// A quiet plug is reconnected at once, then again every RECHECK_GAP_MS.
const MIN_CUT_MS = 60000;
const RECHECK_GAP_MS = 1000;
const VERSIONS = ["3.4", "3.3", "3.5", "3.1"];

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
function withTimeout(p, ms, label) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

class DeviceConnection extends EventEmitter {
  constructor(meta) {
    super();
    this.meta = meta;
    this.byDp = new Map(meta.functions.map((f) => [f.dpId, f]));
    this.byCode = new Map(meta.functions.map((f) => [f.code, f]));
    this.status = {}; // code -> value (mapped functions only)
    this.connected = false;
    this.goodVersion = null;
    this.dev = null;
    this.stopped = false;
    this.queue = Promise.resolve(); // serialize ops on the live socket
    this.lastChangeAt = 0;
    this.lastSeenAt = 0;
    // Until the first snapshot has primed the cache, absorb datapoints silently
    // (the initial values aren't "changes"). Set true once connected.
    this.ready = false;
    this.readingDps = meta.functions.filter((f) => READING_CODES.has(f.code)).map((f) => f.dpId).sort((a, b) => a - b);
    this.readingTickMs = READING_TICK_MS;
    this.readingSlowMs = READING_SLOW_MS;
    this.readingWatchMs = READING_WATCH_MS;
    this.silentMs = SILENT_MS;
    this.mainsAskMs = MAINS_ASK_MS;
    this.minCutMs = MIN_CUT_MS;
    this.recheckGapMs = RECHECK_GAP_MS;
    this.retryMs = RETRY_MS;
    // Set by the gateway: true for the mains plug (always fast, dropped when silent).
    this.keepWatching = () => false;
    this.watchedUntil = 0;
  }

  // Someone is looking at the readings popup: refresh every tick for a while.
  watchReadings() {
    this.watchedUntil = Date.now() + this.readingWatchMs;
  }

  // Ask the device to re-measure its readings: every readingSlowMs normally,
  // every readingTickMs while watched. The answers arrive as dp-refresh packets
  // and flow out as normal "change" events. At most one refresh is in flight.
  // Returns a stop function.
  startReadingRefresh() {
    if (!this.readingDps.length) return () => {};
    let busy = false;
    let last = 0;
    const timer = setInterval(() => {
      const dev = this.dev;
      const now = Date.now();
      if (!dev || !this.connected) return;
      const mains = this.keepWatching();
      if (mains && this.lastSeenAt && now - this.lastSeenAt > this.silentMs) {
        // No answer for a while. The socket may just be stuck, so drop it and let the run loop
        // reconnect at once: only a plug that can't be reached again has lost power.
        if (this.recheck) return;
        this.recheck = true;
        try { dev.disconnect(); } catch {}
        return;
      }
      if (busy) return;
      if (!mains && now >= this.watchedUntil && now - last < this.readingSlowMs) return;
      busy = true;
      last = now;
      const wait = mains ? this.mainsAskMs : OP_TIMEOUT_MS; // a missed mains answer is asked again, not waited out
      this.enqueue(() => withTimeout(dev.refresh({ requestedDPS: this.readingDps }), wait, "refresh"))
        .catch(() => {})
        .finally(() => { busy = false; });
    }, this.readingTickMs);
    return () => clearInterval(timer);
  }

  versionOrder() {
    return [this.meta.version, ...VERSIONS].filter((v, i, a) => v && a.indexOf(v) === i);
  }

  // Fold a raw {dpId: value} map into the status cache; return the changed codes.
  applyDps(dps) {
    const changed = [];
    for (const [dp, v] of Object.entries(dps)) {
      const f = this.byDp.get(Number(dp));
      if (!f) continue;
      if (this.status[f.code] !== v) changed.push({ code: f.code, name: f.name, value: v, prev: this.status[f.code] });
      this.status[f.code] = v;
    }
    this.lastSeenAt = Date.now();
    return changed;
  }

  ingest(dps, source) {
    const changed = this.applyDps(dps);
    // Before the connection is primed, just fill the cache silently.
    if (!this.ready) return;
    if (changed.length) {
      this.lastChangeAt = Date.now();
      for (const c of changed) {
        this.emit("change", {
          deviceId: this.meta.id,
          deviceName: this.meta.cloudName,
          code: c.code,
          name: c.name,
          value: c.value,
          prev: c.prev, // what it was before, so a fan going back to "0" says which speed it left
          at: this.lastChangeAt,
          source, // "push" (proactive) | "poll" (our own get/set response)
        });
      }
    }
  }

  attach(dev) {
    dev.on("error", () => { /* swallow; run loop / disconnect handles recovery */ });
    dev.on("data", (data, cb) => {
      if (data && data.dps) this.ingest(data.dps, cb === 8 ? "push" : "poll");
    });
    dev.on("dp-refresh", (data) => {
      if (data && data.dps) this.ingest(data.dps, "push");
    });
  }

  // One connect attempt on a version; only accept it once get() returns data.
  connectOnce(version, timeoutMs = CONNECT_TIMEOUT_MS) {
    return new Promise((resolve) => {
      const dev = new TuyAPI({ id: this.meta.id, key: this.meta.key, ip: this.meta.ip, version });
      this.attach(dev);
      let settled = false;
      const fail = () => {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        try { dev.disconnect(); } catch {}
        // disconnect() does nothing before the handshake finishes; a half-open socket left behind
        // would take the device's one connection slot.
        try { if (dev.client) dev.client.destroy(); } catch {}
        resolve(null);
      };
      const ok = () => { if (settled) return; settled = true; clearTimeout(t); resolve(dev); };
      const t = setTimeout(fail, timeoutMs);
      dev.once("connected", async () => {
        try {
          const st = await dev.get({ schema: true });
          if (st && st.dps && Object.keys(st.dps).length > 0) { this.applyDps(st.dps); ok(); }
          else fail();
        } catch { fail(); }
      });
      (this.meta.ip ? Promise.resolve() : dev.find())
        .then(() => dev.connect())
        .catch(fail);
    });
  }

  async run() {
    let next = null; // a socket the quiet-plug recheck already opened
    while (!this.stopped) {
      const order = this.goodVersion ? [this.goodVersion] : this.versionOrder();
      let dev = next;
      next = null;
      for (const v of dev ? [] : order) {
        if (this.stopped) return;
        dev = await this.connectOnce(v);
        if (dev) { this.goodVersion = v; break; }
      }
      if (!dev) {
        this.setConnected(false);
        await delay(this.retryMs);
        continue;
      }
      this.dev = dev;
      this.ready = true; // cache primed by connectOnce's verify get; changes now count
      this.lastSeenAt = Date.now(); // it just answered; the silence watch starts from here
      this.setConnected(true);
      const stopReadings = this.startReadingRefresh();
      await new Promise((resolve) => dev.once("disconnected", resolve));
      stopReadings();
      this.dev = null;
      this.ready = false;
      if (this.stopped) return;
      // The mains plug is checked before it counts as a cut, whether it went quiet or closed the socket itself.
      if (this.recheck || this.keepWatching()) {
        this.recheck = false;
        const until = this.lastSeenAt + this.minCutMs;
        while (!next && !this.stopped && Date.now() < until) {
          next = await this.connectOnce(this.goodVersion, Math.max(1, Math.min(CONNECT_TIMEOUT_MS, until - Date.now())));
          if (!next) await delay(this.recheckGapMs);
        }
        if (next) continue; // it answered: the power never went
      }
      this.setConnected(false);
      await delay(this.retryMs);
    }
  }

  setConnected(v) {
    if (this.connected === v) return;
    this.connected = v;
    this.emit("state", { deviceId: this.meta.id, connected: v, version: this.goodVersion });
  }

  // Serialize an op on the live socket (tuyapi tolerates one in-flight request).
  enqueue(fn) {
    const next = this.queue.then(fn, fn);
    this.queue = next.then(() => {}, () => {});
    return next;
  }

  async refresh() {
    if (!this.dev || !this.connected) throw new Error("device not connected");
    return this.enqueue(async () => {
      const st = await withTimeout(this.dev.get({ schema: true }), OP_TIMEOUT_MS, "get");
      if (st && st.dps) this.applyDps(st.dps);
      return this.status;
    });
  }

  async command(commands) {
    if (!this.dev || !this.connected) throw new Error("device not connected");
    const dps = {};
    for (const c of commands) {
      const f = this.byCode.get(c.code);
      if (!f) throw new Error(`unknown control code "${c.code}"`);
      dps[f.dpId] = c.value;
    }
    return this.enqueue(async () => {
      const entries = Object.entries(dps);
      if (entries.length === 1) {
        await withTimeout(this.dev.set({ dps: Number(entries[0][0]), set: entries[0][1] }), OP_TIMEOUT_MS, "set");
      } else {
        const data = {};
        for (const [dp, v] of entries) data[Number(dp)] = v;
        await withTimeout(this.dev.set({ multiple: true, data }), OP_TIMEOUT_MS, "set");
      }
      return true;
    });
  }

  start() { this.run(); }
  stop() { this.stopped = true; try { if (this.dev) this.dev.disconnect(); } catch {} }
}

module.exports = { DeviceConnection };
