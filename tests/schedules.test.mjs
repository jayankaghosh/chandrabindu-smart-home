// Run: node --test tests/
// lib/schedules.ts keeps data/ under the working directory, so each run uses a temp one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schedules-"));
process.chdir(dir);
const rules = await import("../lib/scheduleRules.ts");
const s = await import("../lib/schedules.ts");
const file = path.join(dir, "data/schedules.json");

const fan = { code: "fan_1", name: "Fan", type: "Enum", range: ["0", "25", "50", "75", "100"] };
const rooms = [
  {
    id: "hall",
    name: "Hall",
    devices: [
      {
        id: "panel",
        name: "Panel",
        category: "kg",
        online: true,
        roomId: "hall",
        functions: [
          { code: "switch_1", name: "Light", type: "Boolean" },
          { code: "switch_2", name: "Modem", type: "Boolean", protected: true },
          { code: "switch_3", name: "Router", type: "Boolean", protected: true, superProtected: true },
          { code: "child_lock", name: "Lock", type: "Boolean" },
          fan,
          { code: "mode", name: "Mode", type: "Enum", range: ["sleep", "breeze"] },
        ],
      },
      {
        id: "dimmer",
        name: "Dimmer",
        category: "tgkg",
        online: true,
        roomId: "hall",
        functions: [
          { code: "switch_led_1", name: "Lamp", type: "Boolean" },
          { code: "bright_value_1", name: "Lamp level", type: "Integer", min: 10, max: 1000 },
          { code: "bright_value_2", name: "Other level", type: "Integer", min: 10, max: 1000 },
        ],
      },
      {
        id: "ble",
        name: "BLE lamp",
        category: "dj",
        online: true,
        roomId: "hall",
        bluetooth: true,
        functions: [{ code: "switch_1", name: "Lamp", type: "Boolean" }],
      },
    ],
  },
];
const dev = (id) => rooms[0].devices.find((d) => d.id === id);
const fnOf = (id, code) => dev(id).functions.find((f) => f.code === code);
const NOW = Date.UTC(2026, 11, 19, 20, 0, 0);

test("switches and fans can be scheduled; protected, lifeline, panel lock, modes and Bluetooth can't", () => {
  assert.equal(rules.scheduleTarget(dev("panel"), fnOf("panel", "switch_1"))?.code, "switch_1");
  assert.equal(rules.scheduleTarget(dev("panel"), fan)?.code, "fan_1");
  for (const code of ["switch_2", "switch_3", "child_lock", "mode"])
    assert.equal(rules.scheduleTarget(dev("panel"), fnOf("panel", code)), null, code);
  assert.equal(rules.scheduleTarget(dev("ble"), fnOf("ble", "switch_1")), null);
});

test("a dimmer schedules its own on/off switch, or nothing if it has none", () => {
  assert.equal(rules.scheduleTarget(dev("dimmer"), fnOf("dimmer", "bright_value_1"))?.code, "switch_led_1");
  assert.equal(rules.scheduleTarget(dev("dimmer"), fnOf("dimmer", "bright_value_2")), null);
});

test("validation accepts a delay of 1 min to 7 days and a value that fits the control", () => {
  const ok = rules.validateSchedule(rooms, { deviceId: "panel", code: "switch_1", value: false, delayMin: 90 }, NOW);
  assert.deepEqual(ok, { deviceId: "panel", code: "switch_1", value: false, runAt: NOW + 90 * 60_000, roomId: "hall" });
  assert.equal(rules.validateSchedule(rooms, { deviceId: "panel", code: "fan_1", value: "75", delayMin: 1 }, NOW).value, "75");
  assert.equal(rules.validateSchedule(rooms, { deviceId: "panel", code: "fan_1", value: "0", delayMin: 7 * 24 * 60 }, NOW).value, "0");
  const bad = [
    { deviceId: "panel", code: "switch_1", value: true, delayMin: 0 },
    { deviceId: "panel", code: "switch_1", value: true, delayMin: 7 * 24 * 60 + 1 },
    { deviceId: "panel", code: "switch_1", value: true, delayMin: "15" },
    { deviceId: "panel", code: "switch_1", value: true, delayMin: 1.5 },
    { deviceId: "panel", code: "switch_1", value: "on", delayMin: 15 },
    { deviceId: "panel", code: "fan_1", value: "60", delayMin: 15 },
    { deviceId: "panel", code: "fan_1", value: 50, delayMin: 15 },
    { deviceId: "panel", code: "nope", value: true, delayMin: 15 },
    { deviceId: "ghost", code: "switch_1", value: true, delayMin: 15 },
    { deviceId: "dimmer", code: "bright_value_1", value: 500, delayMin: 15 },
  ];
  for (const input of bad) assert.throws(() => rules.validateSchedule(rooms, input, NOW), Error, JSON.stringify(input));
});

test("protected, super-protected, panel lock and Bluetooth controls are refused", () => {
  for (const [deviceId, code] of [["panel", "switch_2"], ["panel", "switch_3"], ["panel", "child_lock"], ["ble", "switch_1"]])
    assert.throws(() => rules.validateSchedule(rooms, { deviceId, code, value: true, delayMin: 15 }, NOW), Error, code);
});

function reset() {
  fs.rmSync(file, { force: true });
}
const add = (runAt, extra = {}) =>
  s.addSchedule({ deviceId: "panel", code: "switch_1", value: false, runAt, createdBy: "mum", ...extra }, NOW);
function deps(fail) {
  const ran = [];
  const logged = [];
  return {
    ran,
    logged,
    run: async (x) => {
      ran.push(x.id);
      if (fail) throw fail;
    },
    log: (event, x, error) => logged.push([event, x.id, error?.name ?? null]),
  };
}

test("schedules are stored with who set them, listed soonest first, and can be cancelled", () => {
  reset();
  const later = add(NOW + 60 * 60_000);
  const sooner = add(NOW + 15 * 60_000, { createdBy: "admin" });
  assert.match(later.id, /^sch-/);
  assert.equal(later.createdAt, NOW);
  assert.deepEqual(s.listSchedules().map((x) => x.id), [sooner.id, later.id]);
  assert.equal(s.listSchedules()[0].createdBy, "admin");
  assert.equal(s.cancelSchedule(sooner.id), true);
  assert.equal(s.cancelSchedule(sooner.id), false);
  assert.deepEqual(s.listSchedules().map((x) => x.id), [later.id]);
});

test("a due schedule runs once and is removed; a future one waits", async () => {
  reset();
  const due = add(NOW - 1000);
  const future = add(NOW + 60_000);
  const d = deps();
  await s.runDueSchedules(d, NOW);
  assert.deepEqual(d.ran, [due.id]);
  assert.deepEqual(d.logged, []);
  assert.deepEqual(s.listSchedules().map((x) => x.id), [future.id]);
  await s.runDueSchedules(d, NOW);
  assert.deepEqual(d.ran, [due.id]);
});

test("missed while the hub was off: up to 10 min late still runs, later is dropped and logged", async () => {
  reset();
  const late = add(NOW - 10 * 60_000);
  const tooLate = add(NOW - 10 * 60_000 - 1000);
  const d = deps();
  await s.runDueSchedules(d, NOW);
  assert.deepEqual(d.ran, [late.id]);
  assert.deepEqual(d.logged, [["dropped", tooLate.id, null]]);
  assert.deepEqual(s.listSchedules(), []);
});

test("an app lock or a failed command removes the schedule and logs it, with no retry", async () => {
  reset();
  const locked = Object.assign(new Error("App is locked"), { name: "AppLockedError" });
  const x = add(NOW);
  const d = deps(locked);
  await s.runDueSchedules(d, NOW);
  assert.deepEqual(d.ran, [x.id]);
  assert.deepEqual(d.logged, [["failed", x.id, "AppLockedError"]]);
  assert.deepEqual(s.listSchedules(), []);
  await s.runDueSchedules(d, NOW + 5000);
  assert.equal(d.ran.length, 1);
});

test("a schedule is removed from disk before it runs, so a restart mid-run can't repeat it", async () => {
  reset();
  const x = add(NOW);
  let onDisk;
  await s.runDueSchedules(
    { run: async () => (onDisk = JSON.parse(fs.readFileSync(file, "utf8")).schedules.map((y) => y.id)), log: () => {} },
    NOW,
  );
  assert.deepEqual(onDisk, []);
  assert.ok(!onDisk.includes(x.id));
});
