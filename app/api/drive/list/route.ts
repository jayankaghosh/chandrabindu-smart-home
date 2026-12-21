import fs from "node:fs";
import { NextResponse } from "next/server";
import { fail, requireDrive, toEntry } from "@/lib/driveApi";
import { canAddTo, cleanRel, DrivePathError, realRel, resolveInRoot } from "@/lib/drivePaths";
import { getIndex, listEntries, scopeRoot, sortEntries, upsert } from "@/lib/driveIndex";
import type { DriveEntry } from "@/lib/driveIndex";
import { parseKind } from "@/lib/driveQuery";
import { canSee, loadShares, shareInfo, visibleRootsUnder } from "@/lib/driveShares";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const q = new URL(req.url).searchParams;
    const me = ctx.session.username;
    const scope = q.get("scope") === "mine" ? "mine" : "shared";
    const rel = cleanRel(q.get("path") ?? "") || scopeRoot(scope, me);
    if (rel.split("/").some((s) => s.startsWith("."))) throw new DrivePathError("Not found", 404);
    const shares = loadShares();
    const sees = (p: string) => canSee(p, ctx.session, ctx.users, shares);
    const sort = ["name", "date", "size", "type"].includes(q.get("sort") ?? "") ? (q.get("sort") as "name") : "name";
    const opts = { kind: parseKind(q.get("kind")), sort, order: q.get("order") === "desc" ? "desc" as const : "asc" as const };
    const all = getIndex(ctx.root, ctx.users);
    const annotate = (list: DriveEntry[]) => list.map((e) => ({ ...e, ...shareInfo(e.path, ctx.users, shares) }));
    if (rel && !sees(rel)) {
      // A folder above someone's shared items: show just those items, flattened.
      const roots = visibleRootsUnder(rel, all, ctx.session, ctx.users, shares);
      if (!roots.length) throw new DrivePathError("Not found", 404);
      return NextResponse.json({ entries: annotate(sortEntries(roots, opts)), path: rel, canWrite: canAddTo(rel, ctx.session, ctx.users) });
    }
    if (rel) {
      const abs = resolveInRoot(ctx.root, rel, false);
      if (!fs.existsSync(abs) && rel === me) {
        // First visit to your own space: make the folder.
        fs.mkdirSync(abs, { recursive: true });
        upsert(toEntry(ctx.root, rel, ctx.users));
      }
      const real = resolveInRoot(ctx.root, rel, true);
      if (!sees(realRel(ctx.root, real))) throw new DrivePathError("Not found", 404); // a symlink into a hidden folder
      if (!fs.statSync(real).isDirectory()) throw new DrivePathError("Not a folder", 400);
    }
    // At the root, someone's folder shows when it holds something shared.
    const visible = (e: DriveEntry) =>
      sees(e.path) || (rel === "" && visibleRootsUnder(e.path, all, ctx.session, ctx.users, shares).length > 0);
    const entries = listEntries(all, rel, { ...opts, visible });
    return NextResponse.json({ entries: annotate(entries), path: rel, canWrite: canAddTo(rel, ctx.session, ctx.users) });
  } catch (e) {
    return fail(e);
  }
}
