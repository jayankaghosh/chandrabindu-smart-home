import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSession, guard } from "./auth";
import { listUsers, SUPERADMIN_USERNAME } from "./config";
import { homeOnly } from "./lanGuard";
import { DrivePathError, canWrite, cleanRel, kindOf, ownerOf, resolveInRoot } from "./drivePaths.ts";
import type { DriveEntry } from "./driveIndex.ts";
import { UploadError } from "./driveUpload.ts";
import { driveRoot, driveStatus } from "./drive.ts";
import type { Session } from "./auth";

export type DriveCtx = { session: Session; root: string; users: string[] };

export const driveUsers = (): string[] => [SUPERADMIN_USERNAME, ...listUsers().map((u) => u.username)];

/** Signed in, on the home network, drive enabled and plugged in. Returns the context or the response to send. */
export function requireDrive(req: Request): DriveCtx | NextResponse {
  const denied = guard() ?? homeOnly(req);
  if (denied) return denied;
  const st = driveStatus();
  const root = driveRoot();
  if (!st.enabled || !root) return NextResponse.json({ error: "The drive is turned off" }, { status: 404 });
  if (!st.connected) return NextResponse.json({ error: "The drive isn't connected" }, { status: 503 });
  return { session: getSession()!, root, users: driveUsers() };
}

export const fail = (e: unknown): NextResponse => {
  if (e instanceof DrivePathError || e instanceof UploadError) {
    const offset = e instanceof UploadError ? e.offset : undefined;
    return NextResponse.json({ error: e.message, ...(offset !== undefined ? { offset } : {}) }, { status: e.status });
  }
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
};

/** Clean a path and require write rights on it (throws 403). */
export function writable(rel: string, ctx: DriveCtx): string {
  const p = cleanRel(rel);
  if (p.split("/").some((s) => s.startsWith("."))) throw new DrivePathError("Bad path", 400);
  if (!canWrite(p, ctx.session, ctx.users)) throw new DrivePathError("You can't change that", 403);
  return p;
}

/** A folder to put things in: like writable(), but admins may also use the drive root (house folders). */
export function writableDir(rel: string, ctx: DriveCtx): string {
  return cleanRel(rel) === "" && ctx.session.role === "admin" ? "" : writable(rel, ctx);
}

/** A path a reader may fetch: cleaned, no hidden segments, a real entry (never a symlink). Returns the absolute path. */
export function readable(root: string, rel: string): { rel: string; abs: string } {
  const p = cleanRel(rel);
  if (!p || p.split("/").some((s) => s.startsWith("."))) throw new DrivePathError("Not found", 404);
  return { rel: p, abs: entryAbs(root, p) };
}

export function entryAbs(root: string, rel: string): string {
  const abs = resolveInRoot(root, rel, true);
  if (fs.lstatSync(path.join(fs.realpathSync(root), rel)).isSymbolicLink()) throw new DrivePathError("Not found", 404);
  return abs;
}

export const toEntry = (root: string, rel: string, users: string[]): DriveEntry => {
  const st = fs.statSync(path.join(root, rel));
  const name = path.posix.basename(rel);
  return {
    path: rel, name, parent: path.posix.dirname(rel) === "." ? "" : path.posix.dirname(rel),
    owner: ownerOf(rel, users), kind: kindOf(name, st.isDirectory()), size: st.isDirectory() ? 0 : st.size, mtime: st.mtimeMs,
  };
};
