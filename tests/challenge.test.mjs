// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { signChallenge, openChallenge } from "../lib/twoFactor.ts";

const key = "k".repeat(64);
const body = { sub: "maya", cs: "abc", kind: "setup", secret: "SECRET" };

test("a challenge opens with the same key within 5 minutes", () => {
  const t = signChallenge(key, body, 1_000_000);
  assert.deepEqual(openChallenge(key, t, 1_000_000 + 299_000), body);
});

test("expired, tampered or wrongly signed challenges are refused", () => {
  const t = signChallenge(key, body, 1_000_000);
  assert.equal(openChallenge(key, t, 1_000_000 + 301_000), null, "expired");
  assert.equal(openChallenge("x".repeat(64), t, 1_000_000), null, "other key");
  const [p, s] = t.split(".");
  const forged = Buffer.from(JSON.stringify({ ...body, sub: "admin", exp: 9e15 })).toString("base64url");
  assert.equal(openChallenge(key, `${forged}.${s}`, 1_000_000), null, "tampered");
  assert.equal(openChallenge(key, "garbage", 1_000_000), null);
  assert.equal(openChallenge(key, p, 1_000_000), null);
});
