import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { driveStatus } from "@/lib/drive";
import { hubLanUrl } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

// Signed in only (no home-network check) so a client away from home can say why it is blocked.
export async function GET() {
  const denied = guard();
  if (denied) return denied;
  return NextResponse.json({ ...driveStatus(), lanUrl: hubLanUrl() });
}
