import { NextResponse } from "next/server";
import { fail, requireDrive } from "@/lib/driveApi";
import { upsertPath } from "@/lib/driveIndex";
import { appendChunk, CHUNK_SIZE, UploadError, uploadStatus } from "@/lib/driveUpload";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  const st = uploadStatus(ctx.root, params.id, ctx.session.username);
  return st ? NextResponse.json(st) : NextResponse.json({ error: "Unknown upload" }, { status: 404 });
}

/** Pass the body through, but stop (413) rather than read more than one chunk. */
async function* capped(body: ReadableStream<Uint8Array>) {
  let n = 0;
  for await (const piece of body as unknown as AsyncIterable<Uint8Array>) {
    n += piece.length;
    if (n > CHUNK_SIZE) throw new UploadError("Chunk too large", 413);
    yield piece;
  }
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const offset = Number(new URL(req.url).searchParams.get("offset"));
    if (!Number.isSafeInteger(offset) || offset < 0) throw new UploadError("Bad offset", 400);
    const me = ctx.session.username;
    let res;
    try {
      res = await appendChunk(ctx.root, params.id, offset, capped(req.body ?? new ReadableStream({ start: (c) => c.close() })), me);
    } catch (e) {
      // Tell the client where the file really ends so it can resume from there.
      if (e instanceof UploadError && e.status === 413 && e.offset === undefined) e.offset = uploadStatus(ctx.root, params.id)?.offset;
      throw e;
    }
    if (res.done) {
      upsertPath(ctx.root, res.path, ctx.users);
      logAction("DRIVE_UPLOAD", { user: me, path: res.path, size: res.size });
    }
    return NextResponse.json(res);
  } catch (e) {
    return fail(e);
  }
}
