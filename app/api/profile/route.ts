import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { AVATARS, NAME_MAX, readProfile, writeProfile } from "@/lib/profiles";

export const dynamic = "force-dynamic";

/** This person's name and picture on the TVs, and every picture there is (each at /avatars/<id>.png). */
export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ ...readProfile(getSession()!.username), avatars: AVATARS });
}

/** PUT {name?, avatar?}. Open to a paired TV, for its own person. */
export async function PUT(req: Request) {
  const denied = guard();
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const saved = body && typeof body === "object" ? writeProfile(getSession()!.username, body) : null;
  if (!saved) return NextResponse.json({ error: `Use a name of 1 to ${NAME_MAX} letters, and one of the pictures.` }, { status: 400 });
  return NextResponse.json(saved);
}
