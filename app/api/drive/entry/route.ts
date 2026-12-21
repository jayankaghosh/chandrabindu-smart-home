import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { cleanName, isStructural } from "@/lib/drive";
import { entryAbs, fail, requireDrive, seer, writable, writableDir } from "@/lib/driveApi";
import type { DriveCtx } from "@/lib/driveApi";
import { invalidate, removePrefix, upsert } from "@/lib/driveIndex";
import { cleanRel, DrivePathError, ownerOf, resolveInRoot, uniqueName } from "@/lib/drivePaths";
import { dropShares, renameShares } from "@/lib/driveShares";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

/** The entry to change: writable by this user and never a root or a user's top-level folder. */
function target(raw: unknown, ctx: DriveCtx): string {
  if (!seer(ctx)(cleanRel(String(raw ?? "")))) throw new DrivePathError("Not found", 404);
  const rel = writable(String(raw ?? ""), ctx);
  if (isStructural(rel, ctx.users)) throw new DrivePathError("That folder can't be changed", 403);
  entryAbs(ctx.root, rel);
  return rel;
}

/** Bytes in a file, or in all files under a folder. */
function sizeOf(p: string): number {
  const st = fs.lstatSync(p);
  if (!st.isDirectory()) return st.size;
  return fs.readdirSync(p).reduce((n, f) => n + sizeOf(path.join(p, f)), 0);
}

export async function PATCH(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const rel = target(body?.path, ctx);
    const from = entryAbs(ctx.root, rel);
    const parent = path.posix.dirname(rel) === "." ? "" : path.posix.dirname(rel);
    const hasName = body?.name !== undefined;
    const hasTo = body?.to !== undefined;
    if (!hasName && !hasTo) throw new DrivePathError("Nothing to do", 400);
    const name = hasName ? cleanName(body.name) : path.posix.basename(rel);
    let destDir = parent;
    if (hasTo) {
      destDir = writableDir(String(body.to), ctx);
      if (ctx.session.role !== "admin" && ownerOf(destDir, ctx.users) !== ownerOf(rel, ctx.users))
        throw new DrivePathError("You can only move things within your own space", 403);
      if (destDir === rel || destDir.startsWith(rel + "/")) throw new DrivePathError("Can't move a folder into itself", 400);
    }
    const destAbs = resolveInRoot(ctx.root, destDir, true);
    if (!fs.statSync(destAbs).isDirectory()) throw new DrivePathError("Not a folder", 400);
    let finalName = name;
    const same = destDir === parent && name === path.posix.basename(rel);
    if (!same && fs.existsSync(path.join(destAbs, name))) {
      if (hasName) return NextResponse.json({ error: "That name is taken" }, { status: 409 });
      finalName = uniqueName(destAbs, name); // a plain move never overwrites
    }
    const to = destDir ? `${destDir}/${finalName}` : finalName;
    if (to !== rel) {
      fs.renameSync(from, path.join(destAbs, finalName));
      removePrefix(rel);
      invalidate(); // a moved folder takes its whole subtree with it
      // The share flag follows the item; in a house folder it is visible anyway.
      if (ownerOf(to, ctx.users) === "house") dropShares(rel);
      else renameShares(rel, to);
    }
    if (to !== rel) logAction(hasTo ? "DRIVE_MOVE" : "DRIVE_RENAME", { user: ctx.session.username, path: rel, to, size: 0 });
    return NextResponse.json({ ok: true, path: to });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const rel = target(body?.path, ctx);
    const abs = entryAbs(ctx.root, rel);
    const size = sizeOf(abs);
    fs.rmSync(abs, { recursive: true, force: true });
    removePrefix(rel);
    dropShares(rel);
    logAction("DRIVE_DELETE", { user: ctx.session.username, path: rel, size });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
