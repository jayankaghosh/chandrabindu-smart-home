// Two-factor sign-in challenges: a short-lived signed token handed out after the
// password checks out, redeemed with an authenticator code at /api/auth/2fa.
// Nothing is stored until the code is right; during setup the new secret rides in
// the challenge (the client is shown it anyway).

import crypto from "crypto";

const TTL_MS = 5 * 60_000;

export interface ChallengeBody {
  /** Username. */
  sub: string;
  /** The account's credential stamp when the password was checked. */
  cs: string;
  kind: "verify" | "setup";
  /** The new secret, during setup. */
  secret?: string;
}

function mac(key: string, data: string): string {
  return crypto.createHmac("sha256", key).update(`2fa.${data}`).digest("base64url");
}

export function signChallenge(key: string, body: ChallengeBody, nowMs = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...body, exp: nowMs + TTL_MS })).toString("base64url");
  return `${payload}.${mac(key, payload)}`;
}

/** The challenge's body, or null if it is forged, malformed or older than 5 minutes. */
export function openChallenge(key: string, token: string, nowMs = Date.now()): ChallengeBody | null {
  const [payload, sig, extra] = String(token).split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const expected = Buffer.from(mac(key, payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  try {
    const { exp, ...body } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof exp !== "number" || nowMs > exp) return null;
    if (typeof body.sub !== "string" || typeof body.cs !== "string") return null;
    if (body.kind !== "verify" && body.kind !== "setup") return null;
    return body as ChallengeBody;
  } catch {
    return null;
  }
}
