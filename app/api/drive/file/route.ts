import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { contentDisposition } from "@/lib/drive";
import { fail, readable, requireDrive } from "@/lib/driveApi";
import { DrivePathError, mimeOf } from "@/lib/drivePaths";
import { parseRange } from "@/lib/httpRange";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const q = new URL(req.url).searchParams;
    const { rel, abs } = readable(ctx.root, q.get("path") ?? "");
    const st = fs.statSync(abs);
    if (!st.isFile()) throw new DrivePathError("Not a file", 400);
    const name = rel.split("/").pop()!;
    const mime = mimeOf(name);
    // Unknown types are never shown inline.
    const inline = q.get("download") !== "1" && mime !== "application/octet-stream";
    const headers: Record<string, string> = {
      "Content-Type": mime,
      "Accept-Ranges": "bytes",
      "Content-Disposition": contentDisposition(inline ? "inline" : "attachment", name),
      "X-Content-Type-Options": "nosniff",
    };
    const range = parseRange(req.headers.get("range"), st.size);
    if (range === "unsatisfiable") {
      return NextResponse.json({ error: "Range not satisfiable" }, { status: 416, headers: { "Content-Range": `bytes */${st.size}` } });
    }
    if (st.size === 0) return new Response(null, { status: 200, headers: { ...headers, "Content-Length": "0" } });
    const { start, end } = range ?? { start: 0, end: st.size - 1 };
    headers["Content-Length"] = String(end - start + 1);
    if (range) headers["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
    const body = Readable.toWeb(fs.createReadStream(abs, { start, end })) as ReadableStream;
    return new Response(body, { status: range ? 206 : 200, headers });
  } catch (e) {
    return fail(e);
  }
}
