import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { currentIdentity } from "@/lib/config";
import { describeDevice, devicesOf, revokeDevice } from "@/lib/linkedDevices";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

/** The devices this person linked with a code. Not for a paired device: it can't see or sign out the others. */
export async function GET() {
  const denied = guard({ account: true });
  if (denied) return denied;
  const { username } = getSession()!;
  return NextResponse.json({ devices: devicesOf(username, currentIdentity(username)?.stamp ?? "") });
}

/** PUT {client, model, room}: a linked device says what it is, for its own entry only. */
export async function PUT(req: Request) {
  const denied = guard();
  if (denied) return denied;
  const id = getSession()!.deviceId;
  const body = await req.json().catch(() => null);
  if (!id || !body || typeof body !== "object") return NextResponse.json({ error: "Only a linked device can do that." }, { status: 400 });
  describeDevice(id, body);
  return NextResponse.json({ ok: true });
}

/** DELETE ?id=: signs that device out. */
export async function DELETE(req: Request) {
  const denied = guard({ account: true });
  if (denied) return denied;
  const { username } = getSession()!;
  if (!revokeDevice(username, new URL(req.url).searchParams.get("id") ?? ""))
    return NextResponse.json({ error: "That device isn't linked any more." }, { status: 404 });
  logAction("DEVICE_REVOKED", { username });
  return NextResponse.json({ ok: true });
}
