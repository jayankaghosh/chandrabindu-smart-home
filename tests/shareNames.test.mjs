import test from "node:test";
import assert from "node:assert/strict";
import { cleanGuestName, foldName, guestNameTaken } from "../lib/shareNames.ts";

test("guest names", () => {
  assert.equal(cleanGuestName("  Ria  "), "Ria");
  assert.equal(cleanGuestName("Ria (Guest)"), "Ria");
  assert.equal(cleanGuestName(""), null);
  assert.equal(cleanGuestName("a".repeat(25)), null);
  assert.equal(cleanGuestName("<b>"), null);
  assert.equal(cleanGuestName(42), null);
  assert.equal(cleanGuestName("অনু"), "অনু");
  const accounts = ["admin", "joy"];
  for (const n of ["Joy", "JOY", "jöy", "J.o.y", "Jоy", "Admin"]) assert.equal(guestNameTaken(n, accounts), true, n);
  for (const n of ["Joyce", "Ria"]) assert.equal(guestNameTaken(n, accounts), false, n);
  assert.equal(foldName("JоY"), "joy");
  assert.equal(foldName("J\u04e7y"), "joy");
});
