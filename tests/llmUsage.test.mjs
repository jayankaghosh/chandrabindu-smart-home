// Run: node --test tests/
// lib/llmUsage.ts keeps data/ under the working directory, so each run uses a temp one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "llmusage-"));
process.chdir(dir);
const u = await import("../lib/llmUsage.ts");
const file = path.join(dir, "data/llmUsage.json");
const at = (s) => new Date(s);

test("a call adds to the totals and to its day, feature and model", () => {
  let s = u.addUsage(null, { feature: "chat", model: "a/m", promptTokens: 100, completionTokens: 20, costUsd: 0.002 }, at("2026-12-10T10:00:00"));
  s = u.addUsage(s, { feature: "insights", model: "a/m", promptTokens: 50, completionTokens: 5, costUsd: 0.001 }, at("2026-12-10T11:00:00"));
  s = u.addUsage(s, { feature: "chat", model: "b/n", promptTokens: 10, completionTokens: 1, costUsd: 0 }, at("2026-12-11T09:00:00"));
  assert.deepEqual(s.totals, { calls: 3, promptTokens: 160, completionTokens: 26, costUsd: 0.003 });
  assert.equal(s.byDay["2026-12-10"].calls, 2);
  assert.equal(s.byFeature.chat.promptTokens, 110);
  assert.equal(s.byModel["a/m"].calls, 2);
  assert.equal(s.since, at("2026-12-10T10:00:00").toISOString());
});

test("missing or bad numbers count as zero, and no feature is 'other'", () => {
  const s = u.addUsage(null, { model: "x", promptTokens: undefined, completionTokens: NaN, costUsd: null }, at("2026-12-10T10:00:00"));
  assert.deepEqual(s.totals, { calls: 1, promptTokens: 0, completionTokens: 0, costUsd: 0 });
  assert.equal(s.byFeature.other.calls, 1);
});

test("days older than the kept window are dropped", () => {
  let s = u.addUsage(null, { model: "x", promptTokens: 1, completionTokens: 1, costUsd: 0 }, at("2026-01-01T10:00:00"));
  s = u.addUsage(s, { model: "x", promptTokens: 1, completionTokens: 1, costUsd: 0 }, at("2026-12-10T10:00:00"));
  assert.deepEqual(Object.keys(s.byDay), ["2026-12-10"]);
  assert.equal(s.totals.calls, 2, "totals keep everything");
});

test("the summary lists the last 7 days, oldest first, with empty days as zero", () => {
  const s = u.addUsage(null, { model: "x", promptTokens: 3, completionTokens: 2, costUsd: 0.5 }, at("2026-12-15T10:00:00"));
  const sum = u.summarize(s, at("2026-12-17T08:00:00"));
  assert.equal(sum.last7Days.length, 7);
  assert.equal(sum.last7Days[0].day, "2026-12-11");
  assert.equal(sum.last7Days[6].day, "2026-12-17");
  assert.deepEqual(sum.last7Days[4], { day: "2026-12-15", calls: 1, promptTokens: 3, completionTokens: 2, costUsd: 0.5 });
  assert.equal(sum.last7Days[6].calls, 0);
  assert.equal(u.summarize(null, at("2026-12-17T08:00:00")).totals.calls, 0);
});

test("recording writes the file, survives a corrupt file, and reset clears it", () => {
  u.recordLlmUsage({ feature: "chat", model: "x", promptTokens: 4, completionTokens: 2, costUsd: 0.01 });
  u.recordLlmUsage({ feature: "chat", model: "x", promptTokens: 4, completionTokens: 2, costUsd: 0.01 });
  assert.equal(u.readLlmUsage().totals.calls, 2);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).totals.promptTokens, 8);
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter((f) => f.includes(".tmp")), [], "no temp files left");

  fs.writeFileSync(file, "{not json");
  assert.doesNotThrow(() => u.recordLlmUsage({ model: "x", promptTokens: 1, completionTokens: 1, costUsd: 0 }));
  assert.equal(u.readLlmUsage().totals.calls, 1);

  u.resetLlmUsage();
  assert.equal(u.readLlmUsage(), null);
});
