import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { NextResponse } from "next/server";
import { fail, readableBy, requireDrive } from "@/lib/driveApi";
import { kindOf } from "@/lib/drivePaths";
import { thumbJob } from "@/lib/driveThumbs";

export const dynamic = "force-dynamic";

/** A picture of a film near `t` seconds: small for the players' scan, or with `size=screen` to fill the screen that asks to resume. Made when asked and kept nowhere: nothing is prepared or written. */
export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const q = new URL(req.url).searchParams;
    const { rel, abs } = readableBy(ctx, q.get("path") ?? "");
    const t = Number(q.get("t"));
    if (kindOf(rel, false) !== "video" || !(t >= 0 && t < 1e6)) return NextResponse.json({ error: "No picture" }, { status: 404 });
    const width = q.get("size") === "screen" ? 1280 : 320;
    let jpeg: Buffer | null = null;
    // The nearest keyframe before `t`, so one frame is decoded and no more. Shares the thumbnails' two slots.
    const args = ["-v", "error", "-protocol_whitelist", "file", "-noaccurate_seek", "-ss", String(t), "-i", abs, "-map", "0:v:0", "-frames:v", "1", "-vf", `scale=${width}:-2`, "-f", "mjpeg", "pipe:1"];
    await thumbJob(crypto.randomUUID(), (signal) =>
      new Promise((resolve) =>
        execFile("ffmpeg", args, { timeout: 10_000, signal, encoding: "buffer", maxBuffer: 4 << 20 }, (err, out) => {
          if (!err && out.length) jpeg = out;
          resolve(!!jpeg);
        })), req.signal);
    if (!jpeg) return NextResponse.json({ error: "No picture" }, { status: 404 });
    return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    return fail(e);
  }
}
