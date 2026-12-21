import { NextResponse } from "next/server";
import { requireDrive, seer } from "@/lib/driveApi";
import { getIndex, searchEntries } from "@/lib/driveIndex";
import { parseKind } from "@/lib/driveQuery";
import { annotateShares, loadShares } from "@/lib/driveShares";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  const q = new URL(req.url).searchParams;
  const sees = seer(ctx);
  const entries = searchEntries(getIndex(ctx.root, ctx.users), q.get("q") ?? "", {
    scope: q.get("scope") === "mine" ? "mine" : "shared", user: ctx.session.username, kind: parseKind(q.get("kind")),
    visible: (e) => sees(e.path),
    limit: Math.min(Math.max(Number(q.get("limit")) || 200, 1), 1000),
  });
  return NextResponse.json({ entries: annotateShares(entries, ctx.users, loadShares()) });
}
