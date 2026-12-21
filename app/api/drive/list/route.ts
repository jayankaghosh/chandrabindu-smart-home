import fs from "node:fs";
import { NextResponse } from "next/server";
import { fail, requireDrive, toEntry } from "@/lib/driveApi";
import { canAddTo, cleanRel, DrivePathError, resolveInRoot } from "@/lib/drivePaths";
import { getIndex, listEntries, scopeRoot, upsert } from "@/lib/driveIndex";
import { parseKind } from "@/lib/driveQuery";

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
    if (rel) {
      const abs = resolveInRoot(ctx.root, rel, false);
      if (!fs.existsSync(abs) && rel === me) {
        // First visit to your own space: make the folder.
        fs.mkdirSync(abs, { recursive: true });
        upsert(toEntry(ctx.root, rel, ctx.users));
      }
      if (!fs.statSync(resolveInRoot(ctx.root, rel, true)).isDirectory()) throw new DrivePathError("Not a folder", 400);
    }
    const sort = ["name", "date", "size", "type"].includes(q.get("sort") ?? "") ? (q.get("sort") as "name") : "name";
    const entries = listEntries(getIndex(ctx.root, ctx.users), rel, {
      kind: parseKind(q.get("kind")), sort, order: q.get("order") === "desc" ? "desc" : "asc",
    });
    return NextResponse.json({ entries, path: rel, canWrite: canAddTo(rel, ctx.session, ctx.users) });
  } catch (e) {
    return fail(e);
  }
}
