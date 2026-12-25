import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { agree, pending } from "@/lib/confirmations";
import { requireDrive } from "@/lib/driveApi";
import { driveRoot } from "@/lib/drive";
import { readLibrary } from "@/lib/driveLibrary";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

/** `?path=` a video: what this person still has to agree to before it starts. */
export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  return NextResponse.json({ confirmations: pending(ctx.session.username, readLibrary(ctx.root), new URL(req.url).searchParams.get("path") ?? "") });
}

/** POST {path, id}: they agree. Not requireDrive: a paired TV may not change the drive, but its person may answer. */
export async function POST(req: Request) {
  const denied = guard() ?? homeOnly(req);
  if (denied) return denied;
  const root = driveRoot();
  if (!root) return NextResponse.json({ error: "The drive is turned off" }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (typeof body?.path !== "string" || typeof body?.id !== "string" || !agree(getSession()!.username, readLibrary(root), body.path, body.id)) {
    return NextResponse.json({ error: "There is nothing to agree to here" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
