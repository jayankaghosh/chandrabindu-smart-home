import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { gameRoom } from "@/lib/games/hub";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

// A player's selfie, from memory. The address carries ?v=<rev>, so a new selfie is a new address.
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const denied = getSession() ? null : homeOnly(req);
  if (denied) return denied;
  const photo = gameRoom().photo(params.id);
  if (!photo) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(photo.bytes), {
    headers: { "content-type": photo.type, "x-content-type-options": "nosniff", "cache-control": "private, max-age=43200, immutable" },
  });
}
