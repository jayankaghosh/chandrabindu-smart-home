// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";

const r = await import("../lib/powerReadings.ts");

test("live readings are read-only, calibration values and overload protection are hidden", () => {
  for (const c of ["cur_power", "cur_voltage", "cur_current", "add_ele"]) assert.equal(r.isReading(c), true, c);
  for (const c of ["test_bit", "voltage_coe", "electric_coe", "power_coe", "electricity_coe", "overcharge_switch"])
    assert.equal(r.isHiddenControl(c), true, c);
  for (const c of ["switch_1", "child_lock", "countdown_1"]) {
    assert.equal(r.isReading(c), false, c);
    assert.equal(r.isHiddenControl(c), false, c);
  }
  assert.equal(r.isReadOnly("cur_power"), true);
  assert.equal(r.isReadOnly("power_coe"), true);
  assert.equal(r.isReadOnly("switch_1"), false);
});

test("readings are scaled and given friendly units", () => {
  const power = { code: "cur_power", scale: 1, unit: "W" };
  const volts = { code: "cur_voltage", scale: 1, unit: "V" };
  const amps = { code: "cur_current", scale: 0, unit: "mA" };
  assert.equal(r.formatReading(power, 456), "45.6 W");
  assert.equal(r.formatReading(power, 12345), "1,235 W");
  assert.equal(r.formatReading(power, 0), "0 W");
  assert.equal(r.formatReading(volts, 2314), "231 V");
  assert.equal(r.formatReading(amps, 210), "210 mA");
  assert.equal(r.formatReading(amps, 1240), "1.24 A");
  assert.equal(r.formatReading(power, undefined), "–");
  assert.equal(r.formatReading(power, "x"), "–");
});

test("readings get plain names unless the user renamed them", () => {
  assert.equal(r.readingName("cur_power"), "Power");
  assert.equal(r.readingName("cur_voltage"), "Voltage");
  assert.equal(r.readingName("cur_current"), "Current");
  assert.equal(r.readingName("add_ele"), "Energy");
});
