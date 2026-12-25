import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSession, guard } from "./auth";
import { driveFolder, getDriveRetired, listUsers, SUPERADMIN_USERNAME } from "./config";
import { homeOnly } from "./lanGuard";
import { DrivePathError, canWrite, cleanRel, resolveInRoot, theatrePath } from "./drivePaths.ts";
import type { Person } from "./drivePaths.ts";
import { UploadError } from "./driveUpload.ts";
import { driveRoot, driveStatus } from "./drive.ts";
import { assertSees, canSee, loadShares } from "./driveShares.ts";
import type { Session } from "./auth";

export type DriveCtx = { session: Session; root: string; users: Person[] };

/** Whose folders Drive/ holds: the admin's, every user's, and removed users' (theirs stay private). */
export const driveUsers = (): Person[] =>
  [SUPERADMIN_USERNAME, ...listUsers().map((u) => u.username), ...getDriveRetired()].map((username) => ({ username, folder: driveFolder(username) }));

/** Signed in, on the home network, drive enabled and plugged in. Returns the context or the response to send. */
export function requireDrive(req: Request): DriveCtx | NextResponse {
  const denied = guard() ?? homeOnly(req);
  if (denied) return denied;
  const session = getSession()!;
  // A paired device (a TV) only reads the drive, even its own account's folder.
  if (session.paired && req.method !== "GET" && req.method !== "HEAD") {
    return NextResponse.json({ error: "This device can only view the drive" }, { status: 403 });
  }
  const st = driveStatus();
  const root = driveRoot();
  if (!st.enabled || !root) return NextResponse.json({ error: "The drive is turned off" }, { status: 404 });
  if (!st.connected) return NextResponse.json({ error: "The drive isn't connected" }, { status: 503 });
  return { session, root, users: driveUsers() };
}

export const fail = (e: unknown): NextResponse => {
  if (e instanceof DrivePathError || e instanceof UploadError) {
    const offset = e instanceof UploadError ? e.offset : undefined;
    return NextResponse.json({ error: e.message, ...(offset !== undefined ? { offset } : {}) }, { status: e.status });
  }
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
};

/** Clean a path and require write rights on it (throws 403, or 404 for one this person may not see). */
export function writable(rel: string, ctx: DriveCtx): string {
  const p = cleanRel(rel);
  if (p.split("/").some((s) => s.startsWith("."))) throw new DrivePathError("Bad path", 400);
  if (!canSee(p, ctx.session, ctx.users, loadShares())) throw new DrivePathError("Not found", 404);
  if (!canWrite(p, ctx.session, ctx.users)) throw new DrivePathError("You can't change that", 403);
  return p;
}

/** A path a reader may fetch: cleaned, no hidden segments, a real entry (never a symlink). Returns the absolute path. */
export function readable(root: string, rel: string): { rel: string; abs: string } {
  const p = theatrePath(cleanRel(rel));
  if (!p || p.split("/").some((s) => s.startsWith("."))) throw new DrivePathError("Not found", 404);
  return { rel: p, abs: entryAbs(root, p) };
}

/** A predicate for "may this person see that path", reading the share store once. */
export function seer(ctx: DriveCtx): (rel: string) => boolean {
  const shares = loadShares();
  return (rel) => canSee(rel, ctx.session, ctx.users, shares);
}

/** Like readable(), but a path this person may not see answers 404 too. */
export function readableBy(ctx: DriveCtx, rel: string): { rel: string; abs: string } {
  const shares = loadShares();
  if (!canSee(theatrePath(cleanRel(rel)), ctx.session, ctx.users, shares)) throw new DrivePathError("Not found", 404);
  const r = readable(ctx.root, rel);
  assertSees(ctx.root, r.rel, r.abs, ctx.session, ctx.users, shares);
  return r;
}

export function entryAbs(root: string, rel: string): string {
  const abs = resolveInRoot(root, rel, true);
  if (fs.lstatSync(path.join(fs.realpathSync(root), rel)).isSymbolicLink()) throw new DrivePathError("Not found", 404);
  return abs;
}

export { toEntry } from "./driveIndex.ts";
