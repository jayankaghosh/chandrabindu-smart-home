import test from "node:test";
import assert from "node:assert/strict";

const { parseRange } = await import("../lib/httpRange.ts");

test("parseRange", () => {
  assert.deepEqual(parseRange("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange("bytes=100-", 1000), { start: 100, end: 999 });
  assert.deepEqual(parseRange("bytes=-500", 1000), { start: 500, end: 999 });
  assert.deepEqual(parseRange("bytes=900-5000", 1000), { start: 900, end: 999 });
  assert.equal(parseRange("bytes=2000-", 1000), "unsatisfiable");
  assert.deepEqual(parseRange("bytes=0-1,5-9", 1000), { start: 0, end: 1 });
  assert.equal(parseRange(null, 1000), null);
  assert.equal(parseRange("junk", 1000), null);
  assert.equal(parseRange("bytes=5-2", 1000), null);
});
