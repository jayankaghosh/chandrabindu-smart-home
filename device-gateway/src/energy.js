// Records energy for every power-monitoring plug: the live power reading is
// sampled every few seconds and summed into 10-minute windows, appended to
// data/energy/YYYY-MM.jsonl as {at, id, wh, avgW, upSec, seenSec}:
//   at      window start (ms)        wh       energy used in the window
//   avgW    average power while up   upSec    seconds the plug was reachable
//   seenSec seconds the gateway was running in the window (seenSec - upSec = down)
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
      const fn = (conn.meta.functions || []).find((f) => f.code === "cur_power");
      if (!fn) continue;
      const a = this.acc.get(conn.meta.id) || { wh: 0, upMs: 0, seenMs: 0 };
      a.seenMs += dt;
      const raw = conn.status && conn.status.cur_power;
      if (conn.connected && typeof raw === "number") {
        a.upMs += dt;
        a.wh += (raw / 10 ** (fn.scale || 0)) * (dt / 3_600_000);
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
        upSec: Math.round(a.upMs / 1000),
        seenSec: Math.round(a.seenMs / 1000),
      }),
    );
    this.acc.clear();
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const month = new Date(at).toISOString().slice(0, 7);
      fs.appendFileSync(path.join(this.dir, `${month}.jsonl`), lines.join("\n") + "\n");
    } catch {
      /* best-effort, like the usage history */
    }
  }
}

module.exports = { EnergyRecorder };
