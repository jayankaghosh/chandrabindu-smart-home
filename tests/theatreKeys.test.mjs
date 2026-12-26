import assert from "node:assert/strict";
import test from "node:test";
import { heldBackTo, nearest } from "../components/theatre/keys.ts";

const box = (left, top, w = 100, h = 100) => ({ left, top, right: left + w, bottom: top + h });

test("sideways goes to the next card on the same line, never to another line", () => {
  const row = [box(120, 0), box(240, 0), box(120, 200)];
  assert.equal(nearest(box(0, 0), row, "ArrowRight"), 0);
  assert.equal(nearest(box(360, 0), row, "ArrowLeft"), 1);
  assert.equal(nearest(box(240, 200), [box(360, 0)], "ArrowRight"), -1);
});

test("down takes the nearest line first, then the card most in line", () => {
  const below = [box(0, 400), box(240, 120), box(120, 120)];
  assert.equal(nearest(box(130, 0), below, "ArrowDown"), 2);
  assert.equal(nearest(box(0, 600), below, "ArrowUp"), 0);
});

test("there is nowhere to go past the edge", () => assert.equal(nearest(box(0, 0), [box(120, 0)], "ArrowLeft"), -1));

test("holding the left half goes back two seconds a second, and stops at the start", () => {
  assert.equal(heldBackTo(60_000, 0), 60_000);
  assert.equal(heldBackTo(60_000, 5_000), 50_000);
  assert.equal(heldBackTo(3_000, 5_000), 0);
});
