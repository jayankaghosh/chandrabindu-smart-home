import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { approveRequest, waitingRequest } from "@/lib/linkRequests";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

const gone = () => NextResponse.json({ error: "This QR code has expired. Scan the new one on the TV." }, { status: 404 });

/** GET ?id=: what is asking, so a person can tell before they approve it. */
export async function GET(req: Request) {
  const denied = guard({ account: true });
  if (denied) return denied;
  const r = waitingRequest(new URL(req.url).searchParams.get("id") ?? "");
  return r ? NextResponse.json({ device: r.device, ip: r.ip, expiresAt: r.expiresAt }) : gone();
}

/** POST {id}: signs that device in to this person's account, with standard access. Not from a paired device. */
export async function POST(req: Request) {
  const denied = guard({ account: true });
  if (denied) return denied;
  const { username, role } = getSession()!;
  const body = await req.json().catch(() => null);
  const r = approveRequest(typeof body?.id === "string" ? body.id : "", username);
  if (!r) return gone();
  logAction("DEVICE_APPROVED", { username, role, device: r.device });
  return NextResponse.json({ ok: true, device: r.device });
}
