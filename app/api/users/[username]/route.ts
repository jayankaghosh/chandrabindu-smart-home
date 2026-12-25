import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { driveFolder, removeUser, setUserDisabled, setUserPassword, setUserRole, SUPERADMIN_USERNAME } from "@/lib/config";
import { dropUserShares } from "@/lib/driveShares";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// Reset a user's password, change their role and/or turn them off or on (admins only). Body:
// `{password?, role?: "admin" | "user", disabled?: boolean}`. Nobody changes their own role, turns
// themselves off or touches the super admin here. All of it applies on the user's next request.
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

  let body: { password?: unknown; role?: unknown; disabled?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const password = typeof body.password === "string" ? body.password : undefined;
  const role = body.role === "admin" || body.role === "user" ? body.role : undefined;
  const disabled = typeof body.disabled === "boolean" ? body.disabled : undefined;
  if (password === undefined && role === undefined && disabled === undefined) {
    return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  }

  try {
    if (role !== undefined) setUserRole(username, role, by);
    if (password !== undefined) setUserPassword(username, password);
    if (disabled !== undefined) setUserDisabled(username, disabled, by);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  if (role !== undefined) logAction("USER_ROLE", { username, role, by });
  if (password !== undefined) logAction("USER_PASSWORD_RESET", { username, by });
  if (disabled !== undefined) logAction(disabled ? "USER_DISABLE" : "USER_ENABLE", { username, by });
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
    dropUserShares(driveFolder(username));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  logAction("USER_DELETE", { username, by });
  return NextResponse.json({ ok: true });
}
