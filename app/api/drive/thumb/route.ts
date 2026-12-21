import crypto from "node:crypto";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { fail, readable, requireDrive } from "@/lib/driveApi";
import { kindOf } from "@/lib/drivePaths";
import { thumbJob } from "@/lib/driveThumbs";

export const dynamic = "force-dynamic";

let hasFfmpeg: boolean | null = null;
const ffmpegOnPath = () => (hasFfmpeg ??= spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0);

// `signal` kills the process when nobody is waiting for the thumbnail any more.
const make = (args: string[], signal: AbortSignal) =>
  new Promise<boolean>((resolve) => execFile("ffmpeg", args, { timeout: 20_000, signal }, (err) => resolve(!err)));

const duration = (abs: string, signal: AbortSignal) =>
  new Promise<number>((resolve) =>
    execFile("ffprobe", ["-v", "error", "-protocol_whitelist", "file", "-show_entries", "format=duration", "-of", "csv=p=0", abs], { timeout: 10_000, signal }, (err, out) =>
      resolve(err ? 0 : Number(String(out).trim()) || 0)),
  );

/** Write the thumbnail to `out`; false if there is none. */
async function generate(abs: string, kind: "image" | "video" | "audio", size: string, out: string, signal: AbortSignal): Promise<boolean> {
  if (fs.existsSync(out)) return true;
  const tmp = `${out}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp.jpg`;
  const scale = ["-vf", `scale=${size === "backdrop" ? 1280 : 320}:-2`];
  const grab = (pre: string[], map: string[] = []) =>
    make(["-y", "-protocol_whitelist", "file", ...pre, "-i", abs, ...map, "-an", "-frames:v", "1", ...scale, tmp], signal);
  let ok = false;
  if (kind === "video") {
    // about 10 % in; a short clip makes that seek fail, so retry at 1 s
    const d = await duration(abs, signal);
    ok = d > 0 && (await grab(["-ss", String(Math.max(d * 0.1, 0.1).toFixed(2))])) && fs.existsSync(tmp);
    if (!ok && !signal.aborted) ok = (await grab(["-ss", "1"])) && fs.existsSync(tmp);
  } else {
    // audio: the embedded cover art; no picture stream makes ffmpeg fail, so 404
    ok = await grab([], kind === "audio" ? ["-map", "0:v:0"] : []);
  }
  if (!ok || !fs.existsSync(tmp)) {
    fs.rmSync(tmp, { force: true });
    return false;
  }
  fs.renameSync(tmp, out);
  return true;
}

export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    if (!ffmpegOnPath()) return NextResponse.json({ error: "No thumbnails here" }, { status: 404 });
    const { rel, abs } = readable(ctx.root, new URL(req.url).searchParams.get("path") ?? "");
    const kind = kindOf(rel, false);
    if (kind !== "image" && kind !== "video" && kind !== "audio") return NextResponse.json({ error: "No thumbnail" }, { status: 404 });
    const dir = path.join(process.cwd(), "data", "drive-thumbs");
    fs.mkdirSync(dir, { recursive: true });
    const size = new URL(req.url).searchParams.get("size") === "backdrop" ? "backdrop" : "thumb";
    const key = crypto.createHash("sha1").update(`${rel}${fs.statSync(abs).mtimeMs}${size}`).digest("hex");
    const out = path.join(dir, `${key}.jpg`);
    if (!fs.existsSync(out) && !(await thumbJob(key, (signal) => generate(abs, kind, size, out, signal), req.signal)))
      return NextResponse.json({ error: "No thumbnail" }, { status: 404 });
    return new Response(fs.readFileSync(out), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    return fail(e);
  }
}
