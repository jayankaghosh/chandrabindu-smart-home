// Power quality: watches the mains plug's voltage and records problems to
// data/energy/quality-YYYY-MM.jsonl as {type, start, end, extremeV}:
//   low   below lowV for at least minSec      (extremeV = lowest)
//   high  above highV for at least minSec     (extremeV = highest)
//   sag   a drop of sagV or more between readings, until the voltage is back
//         within sagV/2 of where it was, or 60 s  (extremeV = lowest)
// Thresholds come from data/config.json#powerQuality, re-read when it changes.
// While a problem is on, gateway.quality holds {type, active, voltage, start}
// and each change is emitted as `quality` ({active:false} when it ends).
// Nothing is switched off.

const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "..", "..", "data");
const DEFAULTS = { lowV: 200, highV: 250, minSec: 10, sagV: 20 };
const SAG_MAX_MS = 60_000;
const SAMPLE_MS = 1000;

class PowerQuality {
  constructor(gateway, { dir = path.join(DATA, "energy"), configPath = path.join(DATA, "config.json") } = {}) {
    this.gateway = gateway;
    this.dir = dir;
    this.configPath = configPath;
    this.cfg = { ...DEFAULTS };
    this.mainsId = null;
    this.lastV = null;
    this.band = null; // low/high run: {type, start, extremeV, confirmed}
    this.sag = null; // {start, base, extremeV}
    this.shown = null; // what was last emitted
    gateway.quality = null;
  }

  start() {
    this.reload();
    fs.watchFile(this.configPath, { interval: 2000 }, () => this.reload());
    this.timer = setInterval(() => this.sample(Date.now()), SAMPLE_MS);
  }

  stop() {
    clearInterval(this.timer);
    fs.unwatchFile(this.configPath);
  }

  reload() {
    let cfg = {};
    try {
      cfg = JSON.parse(fs.readFileSync(this.configPath, "utf8")) || {};
    } catch {
      /* keep defaults */
    }
    const pq = cfg.powerQuality || {};
    for (const k of Object.keys(DEFAULTS)) this.cfg[k] = Number(pq[k]) > 0 ? Number(pq[k]) : DEFAULTS[k];
    this.mainsId = (cfg.mains && cfg.mains.deviceId) || null;
  }

  // Readings arrive about every 2 s; sampling the live cache each second is close enough
  // and also moves time on for minSec and the sag limit while the value stays the same.
  sample(now) {
    const conn = this.mainsId && this.gateway.connections.get(this.mainsId);
    const fn = conn && (conn.meta.functions || []).find((f) => f.code === "cur_voltage");
    const raw = conn && conn.status && conn.status.cur_voltage;
    if (!fn || !conn.connected || typeof raw !== "number") return this.reset();
    const v = raw / 10 ** (fn.scale || 0);
    this.lastAt = now;
    this.checkSag(v, now);
    this.checkBand(v, now);
    this.lastV = v;
    this.announce(v);
  }

  checkSag(v, now) {
    const { sagV } = this.cfg;
    if (this.sag) {
      this.sag.extremeV = Math.min(this.sag.extremeV, v);
      if (v >= this.sag.base - sagV / 2 || now - this.sag.start >= SAG_MAX_MS) {
        this.record({ type: "sag", start: this.sag.start, end: now, extremeV: this.sag.extremeV });
        this.sag = null;
      }
    } else if (this.lastV !== null && this.lastV - v >= sagV) {
      this.sag = { start: now, base: this.lastV, extremeV: v };
    }
  }

  checkBand(v, now) {
    const { lowV, highV, minSec } = this.cfg;
    const type = v < lowV ? "low" : v > highV ? "high" : null;
    if (this.band && this.band.type !== type) this.endBand(now);
    if (!type) return;
    if (!this.band) this.band = { type, start: now, extremeV: v, confirmed: false };
    const b = this.band;
    b.extremeV = type === "low" ? Math.min(b.extremeV, v) : Math.max(b.extremeV, v);
    if (now - b.start >= minSec * 1000) b.confirmed = true;
  }

  endBand(end) {
    const b = this.band;
    if (b && b.confirmed) this.record({ type: b.type, start: b.start, end, extremeV: b.extremeV });
    this.band = null;
  }

  // The plug is out of reach (usually a power cut): a confirmed low/high ends at the
  // last reading, a sag in progress is the cut itself and is dropped.
  reset() {
    if (this.band) this.endBand(this.lastAt);
    this.sag = null;
    this.lastV = null;
    this.announce(null);
  }

  announce(v) {
    const b = this.band && this.band.confirmed ? this.band : null;
    const cur = b ? { type: b.type, start: b.start } : this.sag ? { type: "sag", start: this.sag.start } : null;
    const next = cur ? { ...cur, active: true, voltage: Math.round(v) } : null;
    const was = this.shown;
    if (JSON.stringify(next) === JSON.stringify(was)) return;
    this.shown = next;
    this.gateway.quality = next;
    if (next || was) this.gateway.emit("quality", next || { active: false });
  }

  record(ev) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.appendFileSync(path.join(this.dir, `quality-${new Date(ev.start).toISOString().slice(0, 7)}.jsonl`), JSON.stringify(ev) + "\n");
    } catch {
      /* best-effort, like the energy windows */
    }
  }
}

module.exports = { PowerQuality, DEFAULTS };
