// Authenticator-app codes (TOTP, RFC 6238: HMAC-SHA1, 30 s steps, 6 digits) and
// one-time backup codes. Pure functions over Node crypto, so any authenticator
// app works and nothing leaves the hub.

import crypto from "crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_MS = 30_000;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random 160-bit secret, base32 (what the authenticator stores). */
export function generateSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

/** The code for one 30-second step. */
export function codeAt(secret: string, step: number, digits = 6): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const bin = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(bin % 10 ** digits).padStart(digits, "0");
}

/**
 * Checks a code against the current step and one either side (clock drift).
 * Returns the matched step, or null. Steps at or before `lastStep` (already
 * used) never match, so a code can't be replayed.
 */
export function verify(secret: string, code: string, nowMs: number, lastStep?: number): number | null {
  const digits = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const now = Math.floor(nowMs / STEP_MS);
  for (const step of [now - 1, now, now + 1]) {
    if (lastStep !== undefined && step <= lastStep) continue;
    const expected = codeAt(secret, step);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(digits))) return step;
  }
  return null;
}

/** The link an authenticator app opens (or encodes as a QR). */
export function otpauthUrl(issuer: string, account: string, secret: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

const BACKUP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** Normalised so case, spaces and the dash don't matter. */
export function hashBackup(code: string): string {
  const norm = code.toLowerCase().replace(/[^a-z0-9]/g, "");
  return crypto.createHash("sha256").update(norm).digest("hex");
}

/** Ten one-time codes like `k3vq-8hzt`, and their hashes (only hashes are stored). */
export function newBackupCodes(): { codes: string[]; hashes: string[] } {
  const codes = new Set<string>();
  while (codes.size < 10) {
    const bytes = crypto.randomBytes(8);
    let c = "";
    for (let i = 0; i < 8; i++) c += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
    codes.add(`${c.slice(0, 4)}-${c.slice(4)}`);
  }
  const list = [...codes];
  return { codes: list, hashes: list.map(hashBackup) };
}
