// Server side of two-factor sign-in: the challenge a client gets once the
// password checks out (or when someone sets up an authenticator from Settings).

import QRCode from "qrcode";
import { currentIdentity, getHouseName, getSessionSecret, getTotp } from "./config";
import { generateSecret, otpauthUrl } from "./totp";
import { openChallenge, signChallenge, type ChallengeBody } from "./twoFactor";

/**
 * The body to send for a code step: `verify` when the person has an authenticator,
 * otherwise `setup` with a fresh secret, its otpauth link and a QR (PNG data URL).
 * `forceSetup` starts setup even when one exists (setting up a new phone).
 */
export async function challengeFor(username: string, forceSetup = false): Promise<Record<string, unknown>> {
  const identity = currentIdentity(username);
  if (!identity) throw new Error("Unknown account");
  if (!forceSetup && getTotp(username)) {
    return { twoFactor: "verify", challenge: signChallenge(getSessionSecret(), { sub: identity.username, cs: identity.stamp, kind: "verify" }) };
  }
  const secret = generateSecret();
  const url = otpauthUrl(getHouseName(), identity.username, secret);
  return {
    twoFactor: "setup",
    challenge: signChallenge(getSessionSecret(), { sub: identity.username, cs: identity.stamp, kind: "setup", secret }),
    secret,
    otpauthUrl: url,
    qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }),
  };
}

/** The challenge's body if it is valid and the account hasn't changed since. */
export function readChallenge(token: string): ChallengeBody | null {
  const body = openChallenge(getSessionSecret(), token);
  if (!body) return null;
  return currentIdentity(body.sub)?.stamp === body.cs ? body : null;
}
