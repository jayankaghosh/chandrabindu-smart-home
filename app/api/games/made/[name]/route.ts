import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { homeOnly } from "@/lib/lanGuard";
import { tvScreens } from "@/lib/tvScreens/screens";

export const dynamic = "force-dynamic";

// A picture or a sound the hub made for a TV app. Its name says what is in it, so it never changes.
// A TV's sound player can't say who it is, and a beep is no secret.
export async function GET(req: Request, { params }: { params: { name: string } }) {
  const denied = homeOnly(req) ?? (params.name.endsWith(".wav") ? null : guard());
  if (denied) return denied;
  const m = tvScreens().made(params.name);
  if (!m) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(m.body), { headers: { "content-type": m.type, "x-content-type-options": "nosniff", "cache-control": "private, max-age=2592000, immutable" } });
}
