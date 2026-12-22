import fs from "node:fs";
import { NextResponse } from "next/server";
import { fail, readableBy, requireDrive } from "@/lib/driveApi";
import { DrivePathError, mimeOf } from "@/lib/drivePaths";
import { canShowAsMp4 } from "@/lib/mkvHeads";

export const dynamic = "force-dynamic";

/** `{as:"mp4"}` once `/api/drive/file?as=mp4` will serve this film, for players that can't jump in an MKV. */
export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const { rel, abs } = readableBy(ctx, new URL(req.url).searchParams.get("path") ?? "");
    const st = fs.statSync(abs);
    if (!st.isFile()) throw new DrivePathError("Not a file", 400);
    const ok = mimeOf(rel) === "video/x-matroska" && (await canShowAsMp4(abs, st, req.signal));
    return NextResponse.json({ as: ok ? "mp4" : null });
  } catch (e) {
    return fail(e);
  }
}
