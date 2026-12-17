import { NextResponse } from "next/server";
import { sessionResponse } from "@/lib/auth";
import { currentIdentity, getTotp, setTotp, useBackupCode, useTotpStep } from "@/lib/config";
import { logAction } from "@/lib/logger";
import { recordFailure, tooManyAttempts } from "@/lib/signInAttempts";
import { hashBackup, newBackupCodes, verify } from "@/lib/totp";
import { readChallenge } from "@/lib/twoFactorServer";

export const dynamic = "force-dynamic";

// The code step of sign-in (and of setting up an authenticator from Settings).
// Body `{challenge, code}`. Setup: the code must come from the new secret; it is
// then saved and ten backup codes are returned once, as `backupCodes`. Verify: an
// authenticator code (each 30 s code works once) or an unused backup code.
// Success signs in exactly like a password sign-in does. A wrong code is a 400;
// 401 means the challenge itself is gone (expired, forged, account changed).
export async function POST(req: Request) {
  if (tooManyAttempts()) {
    return NextResponse.json({ error: "Too many attempts. Wait a minute and try again." }, { status: 429 });
  }
  let challenge = "";
  let code = "";
  try {
    const body = await req.json();
    challenge = typeof body?.challenge === "string" ? body.challenge : "";
    code = typeof body?.code === "string" ? body.code.trim() : "";
  } catch {
    /* empty body */
  }

  const c = readChallenge(challenge);
  if (!c) {
    return NextResponse.json({ error: "That took too long. Sign in again.", expired: true }, { status: 401 });
  }

  if (c.kind === "setup" && c.secret) {
    const step = verify(c.secret, code, Date.now());
    if (step === null) {
      recordFailure();
      return NextResponse.json({ error: "That code isn't right. Check the time on your phone and try the next code." }, { status: 400 });
    }
    const { codes, hashes } = newBackupCodes();
    setTotp(c.sub, c.secret, hashes);
    useTotpStep(c.sub, step);
    logAction("TWO_FACTOR_SETUP", { username: c.sub });
    const identity = currentIdentity(c.sub)!;
    return sessionResponse(req, identity, { backupCodes: codes });
  }

  const totp = getTotp(c.sub);
  if (!totp) return NextResponse.json({ error: "Sign in again.", expired: true }, { status: 401 });
  const step = verify(totp.secret, code, Date.now(), totp.lastStep);
  let how = "code";
  if (step !== null) {
    useTotpStep(c.sub, step);
  } else if (/[a-z]/i.test(code) && useBackupCode(c.sub, hashBackup(code))) {
    how = "backup code";
  } else {
    recordFailure();
    return NextResponse.json({ error: "That code isn't right, or was already used." }, { status: 400 });
  }
  const identity = currentIdentity(c.sub)!;
  logAction("LOGIN", { username: identity.username, role: identity.role, twoFactor: how });
  return sessionResponse(req, identity, how === "backup code" ? { backupLeft: getTotp(c.sub)?.backupLeft ?? 0 } : {});
}
