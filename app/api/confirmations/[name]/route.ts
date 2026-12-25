import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** A picture for a confirmation, put in data/confirmations by hand. */
export async function GET(_req: Request, { params }: { params: { name: string } }) {
  const denied = guard();
  if (denied) return denied;
  const ext = /^[\w-][\w.-]*\.(png|jpe?g|webp)$/i.exec(params.name)?.[1].toLowerCase();
  try {
    if (!ext) throw new Error("not a picture");
    const body = fs.readFileSync(path.join(process.cwd(), "data", "confirmations", params.name));
    return new Response(new Uint8Array(body), { headers: { "Content-Type": TYPES[ext], "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" } });
  } catch {
    return NextResponse.json({ error: "No such picture" }, { status: 404 });
  }
}
