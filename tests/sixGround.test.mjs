import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import fs from "node:fs";

// The page's files name each other without an ending, as the web build wants it.
registerHooks({ resolve: (s, c, next) => {
  const at = s.startsWith("@/") ? new URL("../" + s.slice(2), import.meta.url) : s.startsWith(".") && c.parentURL ? new URL(s, c.parentURL) : null;
  for (const end of [".ts", ".tsx"]) if (at && fs.existsSync(fileURLToPath(at) + end)) return next(pathToFileURL(fileURLToPath(at) + end).href, c);
  return next(s, c);
} });
const { joints, PIECES, MEETS } = await import("../components/games/six/Batter.ts"), { laid } = await import("../components/games/six/space.ts");

test("nothing of the batter ever jumps, in any stroke", () => {

  for (const stroke of ["straight", "pull", "drive", "cut", "out"]) {
    let was = null;
    for (let ms = 0; ms <= 2000; ms += 4) {
      const now = joints(stroke, ms, 1, 0);
      for (const n of PIECES) {
        for (const v of laid(n, now[n])) assert.ok(Number.isFinite(v), `${stroke} ${n} ${ms}`);
        // A bat's end goes 30 metres a second at the most, the rest of them far less.
        if (was) for (const i of [0, 1]) assert.ok(Math.hypot(...now[n][i].map((v, k) => v - was[n][i][k])) < 0.13, `${stroke} ${n} at ${ms}`);
      }
      was = now;
    }
  }
  assert.equal(MEETS, 170);
});

const { where } = await import("../components/games/six/flight.ts"), { default: six } = await import("../lib/games/six.ts"), { kit, seeded } = await import("./gameKit.mjs");

test("the wicket breaks only when the hub says bowled, and never on a ball that was hit", () => {
  const STUMPS = ["post0", "post1", "post2", "bail0", "bail1"], stands = (w) => JSON.stringify(STUMPS.map((n) => w[n])), whole = stands(where(null, null, 0));
  let late = 0, bowled = 0;
  for (let seed = 1; seed < 400; seed++) {
    const k = kit(six, ["a"], { random: seeded(seed * 7919), how: { level: seed % 2 ? "hard" : "easy" } });
    k.state.lag = seed % 260;
    k.host("go");
    const b = k.state.ball, start = k.ctx.now(), press = b.t0 + b.ms - 170 + k.state.lag + (seed % 5) * 45;
    if (b.line) continue;
    // Every fourth is left alone. The TV draws all the while, without knowing what will come.
    const until = seed % 4 ? press : k.clock.at;
    for (let t = start; t < until; t += 8) assert.equal(stands(where(b, null, t)), whole, `broken ${t - b.t0 - b.ms} ms after the bat, before anybody knew`);
    if (seed % 4) { k.wait(press - start); k.tap("a", "swing", { dir: 0, at: press }); } else k.ring();
    const h = k.state.hit, after = stands(where(b, h, h.sure + 1500));
    if (h.out === "bowled") {
      bowled++;
      assert.notEqual(after, whole);
      // It falls from the start, not from halfway.
      assert.equal(stands(where(b, h, h.sure)), whole);
    } else { for (let t = h.sure; t < h.sure + 2000; t += 16) assert.equal(stands(where(b, h, t)), whole); if (press > b.t0 + b.ms) late++; }
    // And the ball is never somewhere else all at once.
    let was = null;
    for (let t = b.t0; t < h.at + 400 && h.out === "bowled"; t += 8) {
      const now = where(b, t < h.sure ? null : h, t).ball;
      if (was && now) assert.ok(Math.hypot(now[0] - was[0], now[1] - was[1]) < 60, `the ball jumps ${Math.hypot(now[0] - was[0], now[1] - was[1])} at ${t - b.t0 - b.ms}, sure ${h.sure - b.t0 - b.ms}`);
      was = now;
    }
  }
  assert.ok(late > 20 && bowled > 20, `${late} ${bowled}`);
});
