import { NextResponse } from "next/server";
import { hubLanUrl, isHomeRequest } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

// Public: lets a client ask whether it is on the home network.
export async function GET(req: Request) {
  return NextResponse.json({ home: isHomeRequest(req), lanUrl: hubLanUrl() });
}
