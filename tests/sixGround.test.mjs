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
