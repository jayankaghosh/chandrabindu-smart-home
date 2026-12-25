import { NextResponse } from "next/server";
import { authenticate, getTwoFactorRequired, isOnboarded } from "@/lib/config";
import { sessionResponse } from "@/lib/auth";
import { logAction } from "@/lib/logger";
import { recordFailure, tooManyAttempts } from "@/lib/signInAttempts";
import { challengeFor } from "@/lib/twoFactorServer";

// Password sign-in. When the house requires an authenticator app, a correct
// password returns a challenge instead of a session: `{twoFactor: "verify" |
// "setup", challenge, ...}`, finished at POST /api/auth/2fa with a code.
export async function POST(req: Request) {
  if (!isOnboarded()) {
    return NextResponse.json(
      { error: "Not set up yet", needsOnboarding: true },
      { status: 409 },
    );
  }

  if (tooManyAttempts()) {
    return NextResponse.json(
      { error: "Too many attempts. Wait a minute and try again." },
      { status: 429 },
    );
  }

  let username = "";
  let password = "";
  try {
    const body = await req.json();
    username = typeof body?.username === "string" ? body.username : "";
    password = typeof body?.password === "string" ? body.password : "";
  } catch {
    username = "";
    password = "";
  }

  await new Promise((r) => setTimeout(r, 300));

  const identity = authenticate(username, password);
  if (!identity) {
    recordFailure();
    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 },
    );
  }

  if (identity.disabled) {
    return NextResponse.json({ error: "This account is turned off. Ask your home's admin to turn it back on." }, { status: 403 });
  }

  if (getTwoFactorRequired()) {
    return NextResponse.json({ username: identity.username, ...(await challengeFor(identity.username)) });
  }

  logAction("LOGIN", { username: identity.username, role: identity.role });
  return sessionResponse(req, identity);
}
