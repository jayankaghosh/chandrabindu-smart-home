import { NextResponse } from "next/server";
import { entryAbs, fail, requireDrive } from "@/lib/driveApi";
import { cleanRel, DrivePathError } from "@/lib/drivePaths";
import { assertSees, canSee, loadShares, setShared, shareRefusal } from "@/lib/driveShares";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

/** PUT {path, shared}: make an item in someone's own folder visible to the whole house, or private again. */
export async function PUT(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body?.shared !== "boolean") throw new DrivePathError("Say shared: true or false", 400);
    const rel = cleanRel(String(body?.path ?? ""));
    const shares = loadShares();
    if (rel.split("/").some((s) => s.startsWith(".")) || !canSee(rel, ctx.session, ctx.users, shares))
      throw new DrivePathError("Not found", 404);
    const refused = shareRefusal(rel, body.shared, ctx.session, ctx.users, shares);
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });
    assertSees(ctx.root, rel, entryAbs(ctx.root, rel), ctx.session, ctx.users, shares); // must exist, real path too
    setShared(rel, body.shared);
    logAction(body.shared ? "DRIVE_SHARE" : "DRIVE_UNSHARE", { user: ctx.session.username, path: rel });
    return NextResponse.json({ path: rel, shared: body.shared });
  } catch (e) {
    return fail(e);
  }
}
