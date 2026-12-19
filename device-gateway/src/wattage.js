// Learns what each control draws from the mains plug: when a control on any other
// device changes, the mains power just before is compared with the power once it
// has settled. Each clean difference is one reading, kept per control (and per fan
// speed) in data/wattage.json as {readings: {key: [W...]}, manual: {key: W}}, where
// key is "deviceId::code" or "deviceId::code::speed". `manual` is written by the
// app (an admin's own figure); the app turns readings into estimates (lib/switchCost.ts).

const fs = require("fs");
const path = require("path");
const { isReadOnly } = require("./readings");

const FILE = path.join(__dirname, "..", "..", "data", "wattage.json");
// The mains plug answers about every 2 s, so these windows hold 3 or so readings each.
const BEFORE_MS = 6000;
const AFTER_FROM_MS = 3000; // a fan or a driver takes a moment to settle
const AFTER_TO_MS = 9000;
const MIN_SAMPLES = 2;
const NOISE_W = 50; // a spread above this before the change means something else was cycling
const FRESH_MS = 3000; // a reading older than this means the plug stopped answering
const KEEP = 30;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

class WattageLearner {
  constructor(gateway, { file = FILE } = {}) {
    this.gateway = gateway;
    this.file = file;
    this.samples = []; // {at, w} of the mains plug
    this.changes = []; // recent control changes, for spotting overlaps
    this.pending = []; // changes waiting for their "after" window
  }

  mainsId() {
    const m = (this.gateway.alwaysOn || []).find((a) => a.kind === "mains");
    return m ? m.deviceId : null;
  }

  start() {
    this.gateway.on("change", (e) => this.onChange(e));
    this.timer = setInterval(() => {
      const now = Date.now();
      this.sample(now);
      this.evaluate(now);
    }, 1000);
  }

  stop() {
    clearInterval(this.timer);
  }

  sample(now) {
    const conn = this.gateway.connections.get(this.mainsId());
    const fn = conn && (conn.meta.functions || []).find((f) => f.code === "cur_power");
    const raw = conn && conn.status.cur_power;
    if (fn && conn.connected && typeof raw === "number" && now - conn.lastSeenAt <= FRESH_MS) {
      this.samples.push({ at: now, w: raw / 10 ** (fn.scale || 0) });
    }
    this.samples = this.samples.filter((s) => s.at > now - 60_000);
  }

  onChange(e) {
    if (!e || isReadOnly(e.code) || e.code === "child_lock" || e.deviceId === this.mainsId()) return;
    this.changes.push(e);
    this.pending.push(e);
  }

  // Learn from every change whose "after" window has passed; returns what each one gave.
  evaluate(now) {
    const due = this.pending.filter((e) => e.at + AFTER_TO_MS <= now);
    if (!due.length) return [];
    this.pending = this.pending.filter((e) => !due.includes(e));
    const out = due.map((e) => this.learn(e)).filter(Boolean);
    this.changes = this.changes.filter((c) => c.at > now - 60_000);
    return out;
  }

  learn(e) {
    const target = readingKey(e);
    if (!target) return null; // e.g. a dimmer's brightness or one fan speed to another
    const { key, sign } = target;
    if (this.changes.some((c) => c !== e && c.at >= e.at - BEFORE_MS && c.at <= e.at + AFTER_TO_MS)) return { key, discard: "overlap" };
    const before = this.samples.filter((s) => s.at >= e.at - BEFORE_MS && s.at < e.at).map((s) => s.w);
    const after = this.samples.filter((s) => s.at >= e.at + AFTER_FROM_MS && s.at <= e.at + AFTER_TO_MS).map((s) => s.w);
    if (before.length < MIN_SAMPLES || after.length < MIN_SAMPLES) return { key, discard: "mains" };
    if (Math.max(...before) - Math.min(...before) > NOISE_W) return { key, discard: "noisy" };
    const watts = Math.round(sign * (median(after) - median(before)) * 10) / 10;
    if (watts < 0) return { key, discard: "negative" };
    this.save(key, watts);
    return { key, watts };
  }

  // Read, add, write: the app writes `manual` to the same file.
  save(key, watts) {
    try {
      let data = {};
      try {
        data = JSON.parse(fs.readFileSync(this.file, "utf8")) || {};
      } catch {
        /* first reading */
      }
      data.readings = data.readings || {};
      data.readings[key] = [...(data.readings[key] || []), watts].slice(-KEEP);
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(data));
    } catch {
      /* best-effort, like the usage history */
    }
  }
}

// What a change teaches, and which way round: on/off of a switch, or a fan going
// between off and one speed. Other changes only spoil overlapping readings.
function readingKey(e) {
  const base = `${e.deviceId}::${e.code}`;
  if (typeof e.value === "boolean") return { key: base, sign: e.value ? 1 : -1 };
  const level = (v) => typeof v === "string" && /^\d+$/.test(v);
  if (!level(e.value) || !level(e.prev)) return null;
  if (e.prev === "0" && e.value !== "0") return { key: `${base}::${e.value}`, sign: 1 };
  if (e.value === "0" && e.prev !== "0") return { key: `${base}::${e.prev}`, sign: -1 };
  return null;
}

module.exports = { WattageLearner };
