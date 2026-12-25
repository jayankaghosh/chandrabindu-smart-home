import { NextResponse } from "next/server";
import { fail, requireDrive, writable } from "@/lib/driveApi";
import { startUpload } from "@/lib/driveUpload";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ctx = requireDrive(req);
  if (ctx instanceof NextResponse) return ctx;
  try {
    const body = await req.json().catch(() => ({}));
    const dir = writable(String(body?.dir ?? ""), ctx);
    return NextResponse.json(startUpload(ctx.root, { dir, name: String(body?.name ?? ""), size: Number(body?.size), user: ctx.session.username }));
  } catch (e) {
    return fail(e);
  }
}
