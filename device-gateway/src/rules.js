// Automation rule engine. Watches data/automations.json and evaluates each rule
// against the gateway's live status caches on every real state change.
//
// Semantics:
//   • Edge-triggered: a rule's THEN actions fire when its IF becomes true (a
//     false→true transition), not repeatedly while it stays true.
//   • Rules are primed to the current state on load, so saving a rule whose
//     condition is already true does NOT fire it retroactively.
//   • Per-rule cooldown prevents rapid re-fire / loops.
//   • Protected controls are never auto-actuated (read from data/config.json).

const fs = require("fs");
const path = require("path");

const AUTOMATIONS_PATH = path.join(__dirname, "..", "..", "data", "automations.json");
const ROUTINES_PATH = path.join(__dirname, "..", "..", "data", "routines.json");
const CONFIG_PATH = path.join(__dirname, "..", "..", "data", "config.json");
const COOLDOWN_MS = 3000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

function loadAutomations() {
  const parsed = readJson(AUTOMATIONS_PATH, null);
  const list = Array.isArray(parsed) ? parsed : parsed && parsed.automations;
  if (!Array.isArray(list)) return [];
  // Rules with a time-of-day or sun trigger are owned by the app's 30s
  // scheduler (this gateway only reacts to device changes, never the clock), so
  // skip them here to avoid double-evaluation.
  return list.filter(
    (r) => !(Array.isArray(r.conditions) && r.conditions.some((c) => c && (c.type === "time" || c.type === "sun"))),
  );
}

function loadRoutine(routineId) {
  const parsed = readJson(ROUTINES_PATH, null);
  const list = Array.isArray(parsed) ? parsed : parsed && parsed.routines;
  if (!Array.isArray(list)) return null;
  return list.find((r) => r && r.id === routineId) || null;
}

function loadProtected() {
  const cfg = readJson(CONFIG_PATH, {});
  const map = cfg && cfg.protectedControls ? cfg.protectedControls : {};
  const set = new Set();
  for (const [deviceId, codes] of Object.entries(map)) {
    for (const code of codes || []) set.add(`${deviceId}::${code}`);
  }
  return set;
}

class RuleEngine {
  constructor(gateway) {
    this.gateway = gateway;
    this.rules = [];
    this.protectedSet = new Set();
    this.prevMatch = new Map(); // ruleId -> boolean
    this.lastFired = new Map(); // ruleId -> ms
  }

  start() {
    this.reload();
    // Re-read rules when the file changes (admin saved via the web UI).
    fs.watchFile(AUTOMATIONS_PATH, { interval: 2000 }, () => this.reload());
    this.gateway.on("change", () => this.onChange());
    // A panel that connects (after a restart or a dropped connection) brings values nobody just changed.
    this.gateway.on("state", (s) => {
      if (s.connected) this.prime((r) => (r.conditions || []).some((c) => c.deviceId === s.deviceId));
    });
    console.log(`Rule engine started (${this.rules.length} automation(s)).`);
  }

  reload() {
    this.rules = loadAutomations();
    // Prime prevMatch to the CURRENT truth of each rule so we only fire on
    // transitions that happen from now on (never retroactively on load).
    this.prevMatch.clear();
    this.prime(() => true);
  }

  prime(which) {
    for (const rule of this.rules.filter(which)) this.prevMatch.set(rule.id, this.evaluate(rule));
  }

  // Current value of a device control from the gateway cache (or undefined).
  currentValue(deviceId, code) {
    const conn = this.gateway.get(deviceId);
    if (!conn || !conn.connected) return undefined;
    return conn.status[code];
  }

  conditionMet(cond) {
    const cur = this.currentValue(cond.deviceId, cond.code);
    if (cur === undefined) return false; // unknown / offline → not met
    if (typeof cur === "boolean") {
      const want =
        cond.value === true ||
        cond.value === "true" ||
        cond.value === "on" ||
        cond.value === 1;
      return cur === want;
    }
    return String(cur) === String(cond.value);
  }

  evaluate(rule) {
    if (!rule.conditions || rule.conditions.length === 0) return false;
    const results = rule.conditions.map((c) => this.conditionMet(c));
    return rule.match === "any" ? results.some(Boolean) : results.every(Boolean);
  }

  onChange() {
    const now = Date.now();
    for (const rule of this.rules) {
      if (rule.enabled === false) continue;
      const match = this.evaluate(rule);
      const prev = this.prevMatch.get(rule.id) || false;
      this.prevMatch.set(rule.id, match);
      if (match && !prev) {
        const last = this.lastFired.get(rule.id) || 0;
        if (now - last < COOLDOWN_MS) continue; // debounce
        this.lastFired.set(rule.id, now);
        this.fire(rule);
      }
    }
  }

  async fire(rule) {
    this.protectedSet = loadProtected(); // read now: a switch may have been protected since the rules were
    console.log(`[automation] "${rule.name}" triggered — running ${rule.actions.length} action(s)`);
    for (const action of rule.actions) {
      if (action && action.type === "routine") {
        await this.runRoutine(action.routineId);
        continue;
      }
      if (this.protectedSet.has(`${action.deviceId}::${action.code}`)) {
        console.log(`[automation]   skip protected control ${action.code} on ${action.deviceId}`);
        continue;
      }
      try {
        await this.gateway.command(action.deviceId, [{ code: action.code, value: action.value }]);
        console.log(`[automation]   set ${action.deviceId} ${action.code} = ${JSON.stringify(action.value)}`);
      } catch (e) {
        console.log(`[automation]   FAILED ${action.deviceId} ${action.code}: ${e.message}`);
      }
    }
  }

  // Run a saved routine's actions (in order, honoring delays), skipping
  // protected controls — used by a "run routine" automation action.
  async runRoutine(routineId) {
    this.protectedSet = loadProtected();
    const routine = loadRoutine(routineId);
    if (!routine || !Array.isArray(routine.actions)) {
      console.log(`[automation]   routine ${routineId} not found`);
      return;
    }
    console.log(`[automation]   run routine "${routine.name}" (${routine.actions.length} action(s))`);
    for (const a of routine.actions) {
      if (this.protectedSet.has(`${a.deviceId}::${a.code}`)) continue;
      const delay = Math.max(0, Number(a.delayMs) || 0);
      if (delay) await sleep(delay);
      try {
        await this.gateway.command(a.deviceId, [{ code: a.code, value: a.value }]);
      } catch (e) {
        console.log(`[automation]   routine FAILED ${a.deviceId} ${a.code}: ${e.message}`);
      }
    }
  }
}

module.exports = { RuleEngine };
