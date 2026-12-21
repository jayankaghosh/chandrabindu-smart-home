import fs from "node:fs";
import { NextResponse } from "next/server";
import { cleanName } from "@/lib/drive";
import { fail, requireDrive, toEntry, writableDir } from "@/lib/driveApi";
import { upsert } from "@/lib/driveIndex";
import { resolveInRoot } from "@/lib/drivePaths";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const rel = [writableDir(String(body?.path ?? ""), ctx), cleanName(body?.name)].filter(Boolean).join("/");
    const abs = resolveInRoot(ctx.root, rel, false);
    if (fs.existsSync(abs)) return NextResponse.json({ error: "That name is taken" }, { status: 409 });
    try {
      fs.mkdirSync(abs); // not recursive: the parent must already exist
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return NextResponse.json({ error: "Folder not found" }, { status: 404 });
      throw e;
    }
    upsert(toEntry(ctx.root, rel, ctx.users));
    logAction("DRIVE_FOLDER", { user: ctx.session.username, path: rel, size: 0 });
    return NextResponse.json({ ok: true, path: rel });
  } catch (e) {
    return fail(e);
  }
}
