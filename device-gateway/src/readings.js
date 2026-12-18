// Energy-monitoring plug datapoints (matches lib/powerReadings.ts in the app).
// Readings are refreshed on a timer and never exposed as controls; calibration
// values and overload protection are never exposed at all.
const READING_CODES = new Set(["cur_power", "cur_voltage", "cur_current", "add_ele"]);
const HIDDEN = /^(test_bit|[a-z]+_coe|overcharge_switch)$/;

const isReadOnly = (code) => READING_CODES.has(code) || HIDDEN.test(code);

module.exports = { READING_CODES, isReadOnly };
