import crypto from "node:crypto";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { fail, readable, requireDrive } from "@/lib/driveApi";
import { kindOf } from "@/lib/drivePaths";

export const dynamic = "force-dynamic";

let hasFfmpeg: boolean | null = null;
const ffmpegOnPath = () => (hasFfmpeg ??= spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0);

const make = (args: string[]) =>
  new Promise<boolean>((resolve) => execFile("ffmpeg", args, { timeout: 20_000 }, (err) => resolve(!err)));

export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    if (!ffmpegOnPath()) return NextResponse.json({ error: "No thumbnails here" }, { status: 404 });
    const { rel, abs } = readable(ctx.root, new URL(req.url).searchParams.get("path") ?? "");
    const kind = kindOf(rel, false);
    if (kind !== "image" && kind !== "video") return NextResponse.json({ error: "No thumbnail" }, { status: 404 });
    const dir = path.join(process.cwd(), "data", "drive-thumbs");
    fs.mkdirSync(dir, { recursive: true });
    const key = crypto.createHash("sha1").update(rel + fs.statSync(abs).mtimeMs).digest("hex");
    const out = path.join(dir, `${key}.jpg`);
    if (!fs.existsSync(out)) {
      const tmp = `${out}.${process.pid}.tmp.jpg`;
      const seek = kind === "video" ? ["-ss", "1"] : [];
      const ok = await make(["-y", ...seek, "-i", abs, "-frames:v", "1", "-vf", "scale=320:-2", tmp]);
      if (!ok || !fs.existsSync(tmp)) {
        fs.rmSync(tmp, { force: true });
        return NextResponse.json({ error: "No thumbnail" }, { status: 404 });
      }
      fs.renameSync(tmp, out);
    }
    return new Response(fs.readFileSync(out), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    return fail(e);
  }
}
