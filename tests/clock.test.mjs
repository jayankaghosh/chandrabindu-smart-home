import assert from "node:assert/strict";
import test from "node:test";
import { dayTimeText, ruleTime, setTimeFormat, timeText } from "../components/clock.ts";

const at = (h, m) => new Date(2026, 11, 25, h, m, 7);
const plain = (s) => s.replace(/\s/g, " ").toLowerCase();

test("times follow the chosen format, midnight and noon included", () => {
  setTimeFormat("12");
  assert.match(plain(timeText(at(18, 30))), /^6:30 pm$/);
  assert.match(plain(timeText(at(0, 5))), /^12:05 am$/);
  assert.match(plain(ruleTime("12:00")), /^12:00 pm$/);
  setTimeFormat("24");
  assert.equal(timeText(at(18, 30)), "18:30");
  assert.equal(timeText(at(0, 5)), "00:05");
  assert.equal(timeText(at(9, 5), true), "09:05:07");
  assert.equal(ruleTime("06:15"), "06:15");
  assert.match(dayTimeText(at(18, 30)), /18:30/);
  assert.match(dayTimeText(at(18, 30), true), /2026.*18:30/);
  setTimeFormat(undefined);
  assert.match(plain(timeText(at(18, 30))), /pm/, "an unknown choice is 12-hour");
});
