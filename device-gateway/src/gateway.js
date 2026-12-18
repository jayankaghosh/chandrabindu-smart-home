// Owns one DeviceConnection per catalog device and exposes a small surface the
// HTTP server (and, later, the rule engine) use: status reads, commands, and a
// single "change" event stream aggregated across all devices.

const EventEmitter = require("events");
const { loadDevices } = require("./catalog");
const { DeviceConnection } = require("./connection");

class Gateway extends EventEmitter {
  constructor() {
    super();
    this.connections = new Map(); // deviceId -> DeviceConnection
    this.locked = false; // set by LoopGuard; when true, all commands are refused
    // Switches that can never be turned off, from any source: the lifeline
    // switch and the mains power plug, each {deviceId,code,kind}. Set by ProtectedGuard.
    this.alwaysOn = [];
    // "deviceId::code" of a mains plug the superadmin switched off on purpose:
    // ProtectedGuard leaves it off until it is turned on again.
    this.deliberateOff = new Set();
  }

  // Is a datapoint value "off"? Lifeline switches are Boolean; be lenient.
  _isOff(v) {
    if (v === false || v === 0) return true;
    if (typeof v === "string") {
      const s = v.toLowerCase();
      return s === "false" || s === "off" || s === "0";
    }
    return false;
  }

  // Build a fresh connection per catalog device. Reused by start() and reinit().
  _spawn() {
    const devices = loadDevices();
    for (const meta of devices) {
      if (!meta.key || (meta.key || "").length !== 16) continue; // can't control without a valid key
      const conn = new DeviceConnection(meta);
      conn.keepWatching = () => this.alwaysOn.some((a) => a.kind === "mains" && a.deviceId === meta.id);
      conn.on("change", (evt) => this.emit("change", evt));
      conn.on("state", (evt) => this.emit("state", evt));
      this.connections.set(meta.id, conn);
      conn.start();
    }
  }

  start() {
    this._spawn();
    console.log(`Gateway managing ${this.connections.size} device connection(s).`);
  }

  /**
   * Tear down every connection cleanly and rebuild from a freshly-read catalog.
   * Call after catalog.json changes (new IP/key/version, added/removed devices).
   * The Gateway instance itself persists, so subscribers (rule engine, SSE) stay
   * wired. Connections reconnect over the next few seconds.
   */
  reinit() {
    this.stop(); // clean-disconnect all existing connections
    this.connections.clear();
    this._spawn();
    console.log(`Gateway re-initialized: ${this.connections.size} device connection(s).`);
    return this.health();
  }

  get(id) {
    return this.connections.get(id) || null;
  }

  // Cached status (instant). Optionally force a live refresh.
  async status(id, { fresh = false } = {}) {
    const conn = this.get(id);
    if (!conn) throw new Error("unknown device");
    if (fresh && conn.connected) {
      try { await conn.refresh(); } catch { /* fall back to cache */ }
    }
    return {
      connected: conn.connected,
      version: conn.goodVersion,
      lastSeenAt: conn.lastSeenAt,
      status: conn.status,
    };
  }

  // A readings popup is open for this device: refresh its readings every second for a while.
  watchReadings(id) {
    const conn = this.get(id);
    if (!conn) throw new Error("unknown device");
    conn.watchReadings();
  }

  // allowMainsOff: the superadmin's own tap in the app (never routines, rules or voice).
  async command(id, commands, { allowMainsOff = false } = {}) {
    // Hard stop: while the loop-protection lock is engaged, refuse every command
    // from every source (automations, groups, protect-restore, the app).
    if (this.locked) throw new Error("app is locked (loop protection)");
    // The lifeline switch can never be turned off, from any source (group sync,
    // rule engine, the app). Turning it ON is fine (that is how it self-restores).
    for (const c of commands || []) {
      const held = c && this._isOff(c.value) && this.alwaysOn.find((a) => a.deviceId === id && a.code === c.code);
      if (!held) continue;
      if (held.kind === "mains" && allowMainsOff) this.deliberateOff.add(`${id}::${c.code}`);
      else throw new Error("super-protected switch cannot be turned off");
    }
    const conn = this.get(id);
    if (!conn) throw new Error("unknown device");
    return conn.command(commands);
  }

  // Current cached status of every device — sent to a new SSE subscriber so it
  // has full state immediately, then live `change` events keep it current.
  snapshot() {
    const devices = [];
    for (const conn of this.connections.values()) {
      devices.push({ id: conn.meta.id, connected: conn.connected, status: conn.status });
    }
    return devices;
  }

  health() {
    const devices = [];
    let connected = 0;
    for (const conn of this.connections.values()) {
      if (conn.connected) connected++;
      devices.push({
        id: conn.meta.id,
        name: conn.meta.cloudName,
        connected: conn.connected,
        version: conn.goodVersion,
        lastSeenAt: conn.lastSeenAt,
        lastChangeAt: conn.lastChangeAt,
      });
    }
    return { total: this.connections.size, connected, devices };
  }

  stop() {
    for (const conn of this.connections.values()) conn.stop();
  }
}

module.exports = { Gateway };
