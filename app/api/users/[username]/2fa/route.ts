import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { resetTotp } from "@/lib/config";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// Reset a user's authenticator (admins only; not your own, not the super admin's).
// Their sessions end and they set up a new one at the next sign-in.
export async function DELETE(
  _req: Request,
  { params }: { params: { username: string } },
) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const by = getSession()!.username;
  const username = decodeURIComponent(params.username);
  try {
    resetTotp(username, by);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  logAction("TWO_FACTOR_RESET", { username, by });
  return NextResponse.json({ ok: true });
}
