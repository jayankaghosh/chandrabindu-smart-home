// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { base32Encode, base32Decode, codeAt, verify, otpauthUrl, newBackupCodes, hashBackup, generateSecret } from "../lib/totp.ts";

const rfcSecret = base32Encode(Buffer.from("12345678901234567890"));

test("RFC 6238 SHA-1 vectors (last 6 digits)", () => {
  assert.equal(codeAt(rfcSecret, Math.floor(59 / 30)), "287082");
  assert.equal(codeAt(rfcSecret, Math.floor(1111111109 / 30)), "081804");
  assert.equal(codeAt(rfcSecret, Math.floor(1234567890 / 30)), "005924");
});

test("base32 round trip", () => {
  const raw = Buffer.from([0, 1, 2, 250, 255, 7, 9]);
  assert.deepEqual(base32Decode(base32Encode(raw)), raw);
  assert.match(generateSecret(), /^[A-Z2-7]{32}$/);
});

test("verify accepts the neighbouring steps only", () => {
  const now = 1_700_000_000_000;
  const step = Math.floor(now / 30000);
  assert.equal(verify(rfcSecret, codeAt(rfcSecret, step), now), step);
  assert.equal(verify(rfcSecret, codeAt(rfcSecret, step - 1), now), step - 1);
  assert.equal(verify(rfcSecret, codeAt(rfcSecret, step + 1), now), step + 1);
  assert.equal(verify(rfcSecret, codeAt(rfcSecret, step - 2), now), null);
  assert.equal(verify(rfcSecret, " " + codeAt(rfcSecret, step).replace(/(...)/, "$1 "), now), step, "spaces ignored");
});

test("a used step can't be used again", () => {
  const now = 1_700_000_000_000;
  const step = Math.floor(now / 30000);
  assert.equal(verify(rfcSecret, codeAt(rfcSecret, step), now, step), null);
  assert.equal(verify(rfcSecret, codeAt(rfcSecret, step - 1), now, step), null, "older than the last used");
});

test("otpauth URL", () => {
  const u = otpauthUrl("Chandrabindu", "joy", "ABC");
  assert.equal(u, "otpauth://totp/Chandrabindu:joy?secret=ABC&issuer=Chandrabindu&algorithm=SHA1&digits=6&period=30");
});

test("backup codes", () => {
  const { codes, hashes } = newBackupCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const c of codes) assert.match(c, /^[a-z2-9]{4}-[a-z2-9]{4}$/);
  assert.equal(hashes[0], hashBackup(codes[0]));
  assert.equal(hashBackup(codes[0].toUpperCase().replace("-", "")), hashes[0], "case and dash don't matter");
});
