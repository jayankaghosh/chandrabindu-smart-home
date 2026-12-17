import { NextResponse } from "next/server";
import { getSession, guard, sessionResponse } from "@/lib/auth";
import { bumpSessionEpoch, getTotp, getTwoFactorRequired, setTwoFactorRequired } from "@/lib/config";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// GET (anyone signed in): whether the house requires an authenticator and
// whether you have one set up. PUT `{required}` (admins): turning it on needs
// your own authenticator set up first (409 `needsSetup`), then signs out every
// session except the one making the change, which gets a fresh session back.
export async function GET() {
  const denied = guard();
  if (denied) return denied;
  const totp = getTotp(getSession()!.username);
  return NextResponse.json({ required: getTwoFactorRequired(), enrolled: Boolean(totp), backupLeft: totp?.backupLeft ?? 0 });
}

export async function PUT(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const session = getSession()!;
  let required = false;
  try {
    required = (await req.json())?.required === true;
  } catch {
    /* treat as off */
  }

  if (!required) {
    setTwoFactorRequired(false);
    logAction("TWO_FACTOR_REQUIRED", { required: false, by: session.username });
    return NextResponse.json({ ok: true, required: false });
  }
  if (!getTotp(session.username)) {
    return NextResponse.json(
      { error: "Set up your own authenticator app first, so you can't be locked out.", needsSetup: true },
      { status: 409 },
    );
  }
  if (getTwoFactorRequired()) return NextResponse.json({ ok: true, required: true });
  setTwoFactorRequired(true);
  bumpSessionEpoch();
  logAction("TWO_FACTOR_REQUIRED", { required: true, by: session.username });
  return sessionResponse(req, session, { required: true });
}
