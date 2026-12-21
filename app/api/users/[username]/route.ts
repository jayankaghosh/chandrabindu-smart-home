import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { removeUser, setUserPassword, setUserRole, SUPERADMIN_USERNAME } from "@/lib/config";
import { dropUserShares } from "@/lib/driveShares";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// Reset a user's password and/or change their role (admins only). Body:
// `{password?}` and/or `{role?: "admin" | "user"}`. Nobody changes their own role
// or the super admin here. A role change applies on the user's next request.
export async function PUT(
  req: Request,
  { params }: { params: { username: string } },
) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const by = getSession()!.username;

  const username = decodeURIComponent(params.username);
  if (username.toLowerCase() === SUPERADMIN_USERNAME) {
    return NextResponse.json(
      { error: "Change the admin password from onboarding, not here." },
      { status: 400 },
    );
  }

  let body: { password?: unknown; role?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const password = typeof body.password === "string" ? body.password : undefined;
  const role = body.role === "admin" || body.role === "user" ? body.role : undefined;
  if (password === undefined && role === undefined) {
    return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  }

  try {
    if (role !== undefined) setUserRole(username, role, by);
    if (password !== undefined) setUserPassword(username, password);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  if (role !== undefined) logAction("USER_ROLE", { username, role, by });
  if (password !== undefined) logAction("USER_PASSWORD_RESET", { username, by });
  return NextResponse.json({ ok: true });
}

// Delete a user (admins only): anyone except yourself and the super admin.
export async function DELETE(
  _req: Request,
  { params }: { params: { username: string } },
) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const by = getSession()!.username;

  const username = decodeURIComponent(params.username);
  try {
    removeUser(username, by);
    dropUserShares(username);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  logAction("USER_DELETE", { username, by });
  return NextResponse.json({ ok: true });
}
