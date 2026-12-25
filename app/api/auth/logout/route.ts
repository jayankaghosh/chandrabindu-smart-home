import { NextResponse } from "next/server";
import { COOKIE_NAME, UNLOCK_COOKIE, authCookieOptions, getSession } from "@/lib/auth";
import { revokeDevice } from "@/lib/linkedDevices";
import { logAction } from "@/lib/logger";

export async function POST(req: Request) {
  logAction("LOGOUT");
  // A linked device that signs out leaves its person's list, and its token is worth nothing from here on.
  const session = getSession();
  if (session?.deviceId) revokeDevice(session.username, session.deviceId);
  const res = NextResponse.json({ ok: true });
  const clear = authCookieOptions(req, 0);
  res.cookies.set(COOKIE_NAME, "", clear);
  res.cookies.set(UNLOCK_COOKIE, "", clear);
  return res;
}
