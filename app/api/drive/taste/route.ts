import { NextResponse } from "next/server";
import { callLlm } from "@/lib/ai";
import { getSession, guard } from "@/lib/auth";
import { getLlm } from "@/lib/config";
import { requireDrive } from "@/lib/driveApi";
import { narrowGroups, readLibrary } from "@/lib/driveLibrary";
import { mergePlaces } from "@/lib/drivePlaces";
import { due, groupsFor, rate, ratingsOf, refresh, suggest, wanted } from "@/lib/driveTaste";
import { driveRoot } from "@/lib/drive";
import { homeOnly } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";
export const maxDuration = 200;

const view = (user: string, root: string) => {
  const library = readLibrary(root);
  const ratings = ratingsOf(user);
  return { ratings, suggested: suggest(library, ratings), wanted: getLlm() ? wanted(user, library) : [] };
};

/** This person's likes, suggestions and `rows`, the narrow groups that suit them. `?wait=1` first gets new ideas from the AI, when some are due (`due`). */
export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  const user = ctx.session.username;
  const llm = getLlm();
  const ask = !!llm && due(user);
  if (ask && new URL(req.url).searchParams.get("wait")) {
    await refresh(user, readLibrary(ctx.root), (q) => callLlm(llm, q, { maxTokens: 700, temperature: 0.7, jsonObject: true, feature: "drive" }));
    return NextResponse.json({ ...view(user, ctx.root), due: false });
  }
  const rows = groupsFor(readLibrary(ctx.root), narrowGroups(ctx.root), ratingsOf(user), mergePlaces(user, {}));
  return NextResponse.json({ ...view(user, ctx.root), rows, due: ask });
}

/** PUT {id, rating: 1 | -1 | 0}. No `rows`: they stay put until the Drive is opened again, so none goes from under the remote. Not requireDrive: a paired TV may not change the drive, but it may say what it likes. */
export async function PUT(req: Request) {
  const denied = guard() ?? homeOnly(req);
  if (denied) return denied;
  const root = driveRoot();
  if (!root) return NextResponse.json({ error: "The drive is turned off" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const id = body?.id, rating = body?.rating;
  if (typeof id !== "string" || !id || id.length > 1024 || ![1, -1, 0].includes(rating)) {
    return NextResponse.json({ error: "Say which one, and 1, -1 or 0" }, { status: 400 });
  }
  const user = getSession()!.username;
  rate(user, id, rating);
  return NextResponse.json(view(user, root));
}
