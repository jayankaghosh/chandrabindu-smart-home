// Records energy for every power-monitoring plug: the live power reading is
// sampled every few seconds and summed into 10-minute windows, appended to
// data/energy/YYYY-MM.jsonl as {at, id, wh, avgW, maxW, avgV, minV, maxV, upSec, seenSec}:
//   at      window start (ms)        wh       energy used in the window
//   avgW    average power while up   maxW     highest power reading
//   avgV/minV/maxV  voltage while up (when the plug reports it)
//   upSec   seconds the plug was reachable
//   seenSec seconds the gateway was running in the window (seenSec - upSec = down)
// Each time a power plug drops off or comes back, data/energy/power-YYYY-MM.jsonl
// gets {at, id, up}: for a drop, `at` is its last answer (when the power went).
// Read by the app's energy report (lib/energy.ts).

const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "..", "data", "energy");
const SAMPLE_MS = 5000;
const WINDOW_MS = 10 * 60 * 1000;

class EnergyRecorder {
  constructor(gateway, { dir = DIR, windowMs = WINDOW_MS, sampleMs = SAMPLE_MS } = {}) {
    this.gateway = gateway;
    this.dir = dir;
    this.windowMs = windowMs;
    this.sampleMs = sampleMs;
    this.window = null; // start of the window being summed
    this.acc = new Map(); // deviceId -> {wh, upMs, seenMs}
    this.last = null; // time of the previous sample
  }

  start() {
    this.timer = setInterval(() => this.sample(Date.now()), this.sampleMs);
    this.gateway.on("state", (e) => this.onState(e, Date.now()));
  }

  // A power plug dropped off (the power went) or came back.
  onState(e, now) {
    const conn = e && this.gateway.connections.get(e.deviceId);
    if (!conn || !(conn.meta.functions || []).some((f) => f.code === "cur_power")) return;
    const at = !e.connected && conn.lastSeenAt ? conn.lastSeenAt : now;
    this.append(`power-${new Date(at).toISOString().slice(0, 7)}.jsonl`, [JSON.stringify({ at, id: e.deviceId, up: !!e.connected })]);
  }

  append(file, lines) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.appendFileSync(path.join(this.dir, file), lines.join("\n") + "\n");
    } catch {
      /* best-effort, like the usage history */
    }
  }

  stop() {
    clearInterval(this.timer);
  }

  // Credit the time since the previous sample to the window that slice ends in,
  // and write a window out as soon as it is complete.
  sample(now) {
    if (this.last !== null) {
      const dt = Math.min(now - this.last, this.sampleMs * 3); // a long pause isn't counted
      const win = Math.floor((now - 1) / this.windowMs) * this.windowMs;
      if (this.window !== null && win !== this.window) this.flush();
      this.window = win;
      if (dt > 0) this.credit(dt);
    }
    this.last = now;
    if (this.window !== null && now === this.window + this.windowMs) this.flush();
  }

  credit(dt) {
    for (const conn of this.gateway.connections.values()) {
      const fns = conn.meta.functions || [];
      const fn = fns.find((f) => f.code === "cur_power");
      if (!fn) continue;
      const vfn = fns.find((f) => f.code === "cur_voltage");
      const a = this.acc.get(conn.meta.id) || { wh: 0, upMs: 0, seenMs: 0, maxW: 0, vSum: 0, vMs: 0, minV: Infinity, maxV: 0 };
      a.seenMs += dt;
      const st = conn.status || {};
      const raw = st.cur_power;
      if (conn.connected && typeof raw === "number") {
        const w = raw / 10 ** (fn.scale || 0);
        a.upMs += dt;
        a.wh += w * (dt / 3_600_000);
        a.maxW = Math.max(a.maxW, w);
        if (vfn && typeof st.cur_voltage === "number") {
          const v = st.cur_voltage / 10 ** (vfn.scale || 0);
          a.vSum += v * dt;
          a.vMs += dt;
          a.minV = Math.min(a.minV, v);
          a.maxV = Math.max(a.maxV, v);
        }
      }
      this.acc.set(conn.meta.id, a);
    }
  }

  flush() {
    const at = this.window;
    this.window = null;
    if (at === null || !this.acc.size) return;
    const lines = [...this.acc].map(([id, a]) =>
      JSON.stringify({
        at,
        id,
        wh: Math.round(a.wh * 100) / 100,
        avgW: a.upMs ? Math.round(a.wh / (a.upMs / 3_600_000)) : 0,
        maxW: Math.round(a.maxW),
        ...(a.vMs ? { avgV: Math.round(a.vSum / a.vMs), minV: a.minV, maxV: a.maxV } : {}),
        upSec: Math.round(a.upMs / 1000),
        seenSec: Math.round(a.seenMs / 1000),
      }),
    );
    this.acc.clear();
    this.append(`${new Date(at).toISOString().slice(0, 7)}.jsonl`, lines);
  }
}

module.exports = { EnergyRecorder };
