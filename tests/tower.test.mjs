import test from "node:test";
import assert from "node:assert/strict";
import tower, { slideAt, REACH, SIZE } from "../lib/games/tower.ts";
import { kit, seeded } from "./gameKit.mjs";

/** Moves the clock to when the block is `off` from the middle, and taps. */
function dropAt(k, off) {
  const s = k.state.now.slide;
  const part = (off / REACH / s.from + 1) / 2;
  k.wait(s.t0 + part * s.ms - k.ctx.now());
  assert.ok(Math.abs(slideAt(s, k.ctx.now()) - off) < 1e-6);
  k.tap(k.state.now.id, "drop", k.ctx.now());
}
const miss = (k) => dropAt(k, SIZE + 20);

test("what hangs over is cut off, close is close enough, and a miss ends the turn", () => {
  const k = kit(tower, ["a"]);
  k.ring();
  dropAt(k, 30);
  assert.deepEqual(k.state.now.top, [30, SIZE, 0, SIZE]);
  assert.deepEqual(k.state.cut.block, [SIZE, SIZE + 30, 0, SIZE]);
  dropAt(k, -40);
  assert.deepEqual(k.state.now.top, [30, SIZE, 0, SIZE - 40]);
  dropAt(k, 4);
  assert.deepEqual(k.state.now.top, [30, SIZE, 0, SIZE - 40]);
  assert.ok(k.state.cut.exact);
  assert.equal(k.state.now.floors, 3);
  miss(k);
  assert.equal(k.state.ended.floors, 3);
  k.ring();
  assert.ok(k.done);
  assert.deepEqual(k.tv().record, { score: 3, name: "A", at: k.record.at });
});

test("a tap counts where the block was when it was made, but not from long ago", () => {
  const k = kit(tower, ["a"]);
  k.ring();
  const s = k.state.now.slide, middle = s.t0 + s.ms / 2;
  k.wait(middle + 150 - k.ctx.now());
  k.tap("a", "drop", middle);
  assert.equal(k.state.now.top[1] - k.state.now.top[0], SIZE);
  const t = k.state.now.slide;
  k.wait(t.t0 + t.ms - k.ctx.now());
  k.tap("a", "drop", t.t0 + t.ms / 2);
  assert.ok(k.state.ended || k.state.now.top[3] - k.state.now.top[2] < SIZE);
});

test("everyone gets a turn; three turns keep the best; a tie gets one last turn each", () => {
  const k = kit(tower, ["a", "b"], { how: { turns: 3 }, random: seeded(2) });
  const floors = { a: [1, 3, 0], b: [2, 3, 1] };
  for (let i = 0; i < 6; i++) {
    k.ring();
    for (let n = floors[k.state.now.id].shift(); n; n--) dropAt(k, 0);
    miss(k);
  }
  assert.deepEqual(k.state.best, { a: 3, b: 3 });
  k.ring();
  assert.ok(k.state.tie && !k.done);
  for (let i = 0; i < 2; i++) {
    k.ring();
    if (k.state.now.id === "b") dropAt(k, 0);
    miss(k);
  }
  k.ring();
  assert.ok(k.done);
  assert.deepEqual(k.tv().ranked, ["b", "a"]);
  assert.equal(kit(tower, ["a"], { last: k.state }).state.turns, 3);
});

test("coming late, stepping back, being skipped and leaving all keep the queue going", () => {
  const k = kit(tower, ["a", "b", "c"], { random: seeded(4) });
  const [x, y, z] = k.state.queue;
  k.come("d");
  assert.deepEqual(k.state.queue, [x, y, z, "d"]);
  k.tap(x, "later");
  assert.deepEqual(k.state.queue, [y, z, "d", x]);
  k.host("skip");
  assert.deepEqual(k.state.queue, [z, "d", x]);
  k.leave(z);
  k.host("go");
  assert.equal(k.state.now.id, "d");
  k.leave("d");
  assert.equal(k.state.step, "next");
  k.ring();
  assert.equal(k.state.now.id, x);
  // Nobody at the phone: the turn ends by itself.
  k.ring();
  assert.ok(k.state.ended.slept);
  k.leave(x);
  k.leave(y);
  assert.ok(k.done);
});

test("a pause doesn't move the block, and nobody drops for someone else", () => {
  const k = kit(tower, ["a", "b"], { random: seeded(4) });
  k.ring();
  const id = k.state.now.id, before = slideAt(k.state.now.slide, k.ctx.now() + 500);
  k.back(60_000);
  assert.equal(slideAt(k.state.now.slide, k.ctx.now() + 500), before);
  k.wait(900);
  k.tap(id === "a" ? "b" : "a", "drop", k.ctx.now());
  assert.equal(k.state.now.floors, 0);
  assert.equal(k.state.cut, null);
});

test("from the eighth floor its speed and side can't be learnt by heart", () => {
  const at = (floor) => new Set(Array.from({ length: 40 }, (_, i) => {
    const k = kit(tower, ["a", "b"], { random: seeded(i * 977 + 1) });
    k.ring();
    while (k.state.now.floors < floor && !k.done) dropAt(k, 0);
    return `${k.state.now.slide.ms} ${k.state.now.slide.from}`;
  }));
  assert.equal(at(3).size, 1);
  assert.ok(at(12).size > 20);
});
