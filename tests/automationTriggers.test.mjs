// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const t = await import("../lib/automationTriggers.ts");
const SUN = { sunrise: "06:33", sunset: "18:04" };
const at = (hhmm) => new Date(`2026-12-25T${hhmm}:00`);
const rule = (conditions, extra = {}) => ({ id: "a1", name: "Off", enabled: true, match: "all", conditions, actions: [], ...extra });
const sunrise = rule([{ type: "sun", event: "sunrise", offsetMin: 0 }]);
const guarded = rule([{ type: "time", time: "06:33" }, { type: "device", deviceId: "d", code: "s", value: true }]);
const due = (a, hhmm, o = {}) => t.dueTriggers(a, { now: at(hhmm), sun: SUN, fired: new Map(), startup: false, savedAt: 0, ...o });

test("a trigger is due from its minute until 5 minutes later", () => {
  assert.equal(due(sunrise, "06:32").length, 0);
  assert.equal(due(sunrise, "06:33").length, 1);
  assert.equal(due(sunrise, "06:38").length, 1);
  assert.equal(due(sunrise, "06:39").length, 0);
  assert.equal(due(sunrise, "06:33", { sun: null }).length, 0);
});

test("after a restart, one missed in the last 30 minutes still runs, an older one doesn't", () => {
  assert.equal(due(sunrise, "07:03", { startup: true }).length, 1);
  assert.equal(due(sunrise, "07:04", { startup: true }).length, 0);
  assert.equal(due(sunrise, "06:20", { startup: true }).length, 0);
});

test("a restart never runs a rule that already ran, that was saved after its time, or whose IF is about another moment", () => {
  const fired = new Map(due(sunrise, "06:33").map((k) => [k, "2026-12-25"]));
  assert.equal(due(sunrise, "06:50", { startup: true, fired }).length, 0);
  assert.equal(due(sunrise, "06:50", { startup: true, savedAt: at("06:45").getTime() }).length, 0);
  assert.equal(due(guarded, "06:50", { startup: true }).length, 0);
  assert.equal(due(guarded, "06:36", { startup: true }).length, 1);
});

test("a trigger moved to a later time runs again the same day", () => {
  const early = rule([{ type: "time", time: "06:00" }]);
  const fired = new Map(due(early, "06:00").map((k) => [k, "2026-12-25"]));
  assert.equal(due(early, "06:01", { fired }).length, 0);
  assert.equal(due(rule([{ type: "time", time: "09:00" }]), "09:00", { fired }).length, 1);
});

test("a slow rule is marked before it runs, so the next check doesn't run it again", async () => {
  const fired = new Map();
  let runs = 0;
  let finish;
  const deps = { autos: [sunrise], sun: SUN, fired, startup: false, savedAt: 0, save: () => {}, guardsPass: async () => true,
    fire: () => { runs++; return new Promise((r) => (finish = r)); } };
  const first = t.runDueAutomations({ ...deps, now: at("06:33") });
  await new Promise((r) => setImmediate(r));
  await t.runDueAutomations({ ...deps, now: at("06:34") });
  assert.equal(runs, 1);
  finish();
  await first;
});

test("two checks waiting on the same slow IF run the rule once", async () => {
  let runs = 0;
  let pass;
  const gate = new Promise((r) => (pass = r));
  const deps = { autos: [guarded], sun: SUN, fired: new Map(), startup: false, savedAt: 0, save: () => {}, guardsPass: () => gate, fire: async () => { runs++; } };
  const both = [t.runDueAutomations({ ...deps, now: at("06:33") }), t.runDueAutomations({ ...deps, now: at("06:34") })];
  pass(true);
  await Promise.all(both);
  assert.equal(runs, 1);
});

test("an IF that doesn't hold yet is checked again", async () => {
  const fired = new Map();
  let runs = 0;
  const deps = { autos: [guarded], sun: SUN, fired, startup: false, savedAt: 0, save: () => {}, fire: async () => { runs++; } };
  await t.runDueAutomations({ ...deps, now: at("06:33"), guardsPass: async () => false });
  await t.runDueAutomations({ ...deps, now: at("06:34"), guardsPass: async () => true });
  assert.equal(runs, 1);
});

test("switches that didn't answer are tried again, and given up on in the end", async () => {
  const tried = [];
  let waits = 0;
  const left = await t.retryFailed(["a", "b"], async (x) => {
    tried.push(x);
    if (x === "b" || tried.length < 3) throw new Error("not connected");
  }, async () => { waits++; });
  assert.deepEqual(left, ["b"]);
  assert.deepEqual(tried, ["a", "b", "a", "b", "b", "b"]);
  assert.equal(waits, 4);
});

test("the timers start with the server, not with a page", () => {
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.doesNotMatch(read("app/layout.tsx"), /startAutomationScheduler|startScheduleRunner/);
  assert.match(read("instrumentation.ts"), /startAutomationScheduler\(\)[\s\S]*startScheduleRunner\(\)/);
  assert.match(read("next.config.mjs"), /instrumentationHook: true/);
});
