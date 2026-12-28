import { NextResponse } from "next/server";
import { aboutVideo } from "@/lib/driveAbout";
import { fail, readableBy, requireDrive } from "@/lib/driveApi";

export const dynamic = "force-dynamic";

/** `?path=` a video: its year, directors, story, cast and trivia, for the players' About. */
export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const { rel } = readableBy(ctx, new URL(req.url).searchParams.get("path") ?? "");
    return NextResponse.json({ about: aboutVideo(ctx.root, rel) });
  } catch (e) {
    return fail(e);
  }
}
