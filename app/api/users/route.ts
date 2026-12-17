import { NextResponse } from "next/server";
import { getSession, guard } from "@/lib/auth";
import { addUser, listUsers } from "@/lib/config";
import { logAction } from "@/lib/logger";

export const dynamic = "force-dynamic";

// List the users (admins only). Never returns password hashes.
export async function GET() {
  const denied = guard({ admin: true });
  if (denied) return denied;
  // `me` lets the list hide changes nobody may make to themselves.
  return NextResponse.json({ users: listUsers(), me: getSession()!.username });
}

// Create a user, standard or admin (admins only).
export async function POST(req: Request) {
  const denied = guard({ admin: true });
  if (denied) return denied;

  let body: { username?: unknown; password?: unknown; role?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";
  const role = body.role === "admin" ? "admin" : "user";

  try {
    addUser(username, password, role);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  logAction("USER_CREATE", { username: username.trim(), role });
  return NextResponse.json({ ok: true });
}
