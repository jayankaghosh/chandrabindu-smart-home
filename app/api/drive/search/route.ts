import { NextResponse } from "next/server";
import { requireDrive, seer } from "@/lib/driveApi";
import { homeOf } from "@/lib/drivePaths";
import { getIndex, isOwn, parseScope, searchEntries } from "@/lib/driveIndex";
import { parseKind } from "@/lib/driveQuery";
import { annotateShares, loadShares } from "@/lib/driveShares";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  const q = new URL(req.url).searchParams;
  const sees = seer(ctx);
  // `own=1` leaves out what only belongs to the films (artwork, library.json, subtitles), which would crowd out someone's own files.
  const own = !!q.get("own");
  const found = searchEntries(getIndex(ctx.root, ctx.users), q.get("q") ?? "", {
    scope: parseScope(q.get("scope")), home: homeOf(ctx.session.username, ctx.users), kind: parseKind(q.get("kind")),
    visible: (e) => (!own || isOwn(e)) && sees(e.path),
    limit: Infinity,
  });
  // A long list comes in parts: ask again from `offset` until `total` is reached.
  const limit = Math.min(Math.max(Math.floor(Number(q.get("limit"))) || 200, 1), 1000);
  const offset = Math.max(Math.floor(Number(q.get("offset"))) || 0, 0);
  return NextResponse.json({ entries: annotateShares(found.slice(offset, offset + limit), ctx.users, loadShares()), total: found.length });
}
