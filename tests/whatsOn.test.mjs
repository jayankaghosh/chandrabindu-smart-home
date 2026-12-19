// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";

const { whatsOn, countsAsOn } = await import("../lib/onCount.ts");

const fan = { code: "fan_1", name: "Fan", type: "Enum", range: ["0", "25", "50", "75", "100"] };
const panel = (id, roomId, functions, extra = {}) => ({ id, name: `${id} panel`, category: "kg", online: true, roomId, functions, ...extra });
const rooms = [
  {
    id: "hall",
    name: "Hall",
    devices: [
      panel("p1", "hall", [
        { code: "switch_1", name: "Light", type: "Boolean" },
        { code: "switch_2", name: "Modem", type: "Boolean", protected: true },
        { code: "switch_3", name: "Router", type: "Boolean", protected: true, superProtected: true },
        { code: "child_lock", name: "Child lock", type: "Boolean" },
        { code: "bright", name: "Dimmer", type: "Integer", min: 10, max: 1000 },
        fan,
      ]),
      panel("bt", "hall", [{ code: "switch_1", name: "Lamp", type: "Boolean" }], { bluetooth: true }),
    ],
  },
  { id: "empty", name: "Empty", devices: [] },
  {
    id: "study",
    name: "Study",
    locked: true,
    unlocked: false,
    devices: [panel("p2", "study", [{ code: "switch_1", name: "", type: "Boolean" }])],
  },
  {
    id: "bed",
    name: "Bed",
    locked: true,
    unlocked: true,
    devices: [panel("p3", "bed", [{ code: "switch_1", name: "Lamp", type: "Boolean" }])],
  },
];
const allOn = {
  p1: { reachable: true, values: { switch_1: true, switch_2: true, switch_3: true, child_lock: true, bright: 500, fan_1: "50" } },
  bt: { reachable: true, values: { switch_1: true } },
  p2: { reachable: true, values: { switch_1: true } },
  p3: { reachable: true, values: { switch_1: true } },
};

test("lists only what counts as on, grouped by room in house order", () => {
  const groups = whatsOn(rooms, allOn);
  assert.deepEqual(groups.map((g) => g.roomId), ["hall", "study", "bed"]);
  assert.deepEqual(
    groups[0].rows.map((r) => [r.deviceId, r.code, r.name, r.deviceName, r.speed, r.offValue, r.locked]),
    [
      ["p1", "switch_1", "Light", "p1 panel", undefined, false, false],
      ["p1", "fan_1", "Fan", "p1 panel", "50", "0", false],
    ],
  );
});

test("the rows match the on count exactly (bluetooth has no live state)", () => {
  const status = { ...allOn, bt: undefined };
  const rows = whatsOn(rooms, status).flatMap((g) => g.rows);
  let count = 0;
  for (const r of rooms) for (const d of r.devices) for (const f of d.functions) if (countsAsOn(f, status[d.id]?.values?.[f.code])) count++;
  assert.equal(rows.length, count);
});

test("rooms the session hasn't unlocked are listed but locked; unnamed controls use the device name", () => {
  const groups = whatsOn(rooms, allOn);
  assert.deepEqual(groups[1].rows.map((r) => [r.name, r.locked]), [["p2 panel", true]]);
  assert.equal(groups[2].rows[0].locked, false);
});

test("fans at 0 and switches off drop out; nothing on gives no groups", () => {
  const off = { p1: { reachable: true, values: { switch_1: false, fan_1: "0" } }, p2: { reachable: false, values: {} } };
  assert.deepEqual(whatsOn(rooms, off), []);
  assert.deepEqual(whatsOn(null, allOn), []);
});

const { offlineDevices } = await import("../lib/onCount.ts");

test("offline lists exactly the devices that don't answer, by room, with their controls", () => {
  const status = { p1: { reachable: false, values: {} }, p2: { reachable: null, values: {} }, p3: { reachable: false, values: {} } };
  assert.deepEqual(offlineDevices(rooms, status), [
    { roomId: "hall", roomName: "Hall", devices: [{ id: "p1", name: "p1 panel", controls: ["Light", "Modem", "Router", "Fan"] }] },
    { roomId: "bed", roomName: "Bed", devices: [{ id: "p3", name: "p3 panel", controls: ["Lamp"] }] },
  ]);
  assert.deepEqual(offlineDevices(rooms, allOn), []);
  assert.deepEqual(offlineDevices(null, status), []);
});
