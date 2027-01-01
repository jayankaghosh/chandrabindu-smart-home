import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authCookieOptions } from "@/lib/auth";
import { PLAYER_COOKIE, gameRoom } from "@/lib/games/hub";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";
const MOST = 400_000;

// A phone on the home Wi-Fi joins with a name and a selfie. No account: the cookie is a key to this game's room only.
export async function POST(req: Request) {
  const denied = homeOnly(req);
  if (denied) return denied;
  if (Number(req.headers.get("content-length") ?? Infinity) > MOST) return NextResponse.json({ error: "That photo is too big." }, { status: 413 });
  const ask = await req.json().catch(() => null);
  if (!ask || typeof ask !== "object") return NextResponse.json({ error: "What should we call you?" }, { status: 400 });
  const r = gameRoom().join(ask, cookies().get(PLAYER_COOKIE)?.value);
  if ("error" in r) return NextResponse.json(r, { status: 409 });
  const res = NextResponse.json({ ok: true });
  // Never "secure": one game is joined over https, and a browser won't let the next one, over http, replace such a cookie.
  res.cookies.set(PLAYER_COOKIE, r.token, { ...authCookieOptions(req, 24 * 60 * 60), secure: false, path: "/api/games" });
  return res;
}
