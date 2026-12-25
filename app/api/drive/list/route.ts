import fs from "node:fs";
import { NextResponse } from "next/server";
import { fail, requireDrive, toEntry } from "@/lib/driveApi";
import { canWrite, cleanRel, DrivePathError, homeOf, PEOPLE, realRel, resolveInRoot } from "@/lib/drivePaths";
import { getIndex, listEntries, parseScope, scopeRoot, sortEntries, upsert } from "@/lib/driveIndex";
import type { DriveEntry } from "@/lib/driveIndex";
import { parseKind } from "@/lib/driveQuery";
import { annotateShares, canSee, loadShares, visibleRootsUnder } from "@/lib/driveShares";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const q = new URL(req.url).searchParams;
    const home = homeOf(ctx.session.username, ctx.users);
    const scope = parseScope(q.get("scope"));
    const asked = cleanRel(q.get("path") ?? "");
    const rel = asked || scopeRoot(scope, home);
    if (rel.split("/").some((s) => s.startsWith("."))) throw new DrivePathError("Not found", 404);
    const shares = loadShares();
    const sees = (p: string) => canSee(p, ctx.session, ctx.users, shares);
    const sort = ["name", "date", "size", "type"].includes(q.get("sort") ?? "") ? (q.get("sort") as "name") : "name";
    const opts = { kind: parseKind(q.get("kind")), sort, order: q.get("order") === "desc" ? "desc" as const : "asc" as const };
    const all = getIndex(ctx.root, ctx.users);
    const annotate = (list: DriveEntry[]) => annotateShares(list, ctx.users, shares);
    const allOthers = scope === "others" && !asked;
    if (allOthers || !sees(rel)) {
      // All that others share, or a folder above someone's shared items: just those items, flattened.
      const roots = visibleRootsUnder(rel, all, ctx.session, ctx.users, shares);
      if (!roots.length && !allOthers) throw new DrivePathError("Not found", 404);
      return NextResponse.json({ entries: annotate(sortEntries(roots, opts)), path: asked, canWrite: false });
    }
    if (rel) {
      const abs = resolveInRoot(ctx.root, rel, false);
      if (!fs.existsSync(abs) && rel === home) {
        // First visit to your own space: make the folder.
        fs.mkdirSync(abs, { recursive: true });
        upsert(toEntry(ctx.root, rel, ctx.users));
      }
      const real = resolveInRoot(ctx.root, rel, true);
      if (!sees(realRel(ctx.root, real))) throw new DrivePathError("Not found", 404); // a symlink into a hidden folder
      if (!fs.statSync(real).isDirectory()) throw new DrivePathError("Not a folder", 400);
    }
    // In Drive/, someone's folder shows when it holds something shared.
    const visible = (e: DriveEntry) =>
      sees(e.path) || (rel === PEOPLE && visibleRootsUnder(e.path, all, ctx.session, ctx.users, shares).length > 0);
    const entries = listEntries(all, rel, { ...opts, visible });
    return NextResponse.json({ entries: annotate(entries), path: rel, canWrite: canWrite(rel, ctx.session, ctx.users) });
  } catch (e) {
    return fail(e);
  }
}
