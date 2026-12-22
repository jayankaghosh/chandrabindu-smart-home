import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { challengeFor } from "@/lib/twoFactorServer";

export const dynamic = "force-dynamic";

// Start setting up an authenticator for the signed-in person (or a new phone):
// returns a setup challenge, finished at POST /api/auth/2fa, which re-issues the
// session (other sessions of this account end, since its stamp changes).
export async function POST() {
  const denied = guard({ account: true });
  if (denied) return denied;
  return NextResponse.json(await challengeFor(getSession()!.username, true));
}
