import os from "node:os";
import { NextResponse } from "next/server";
import { isHomeAddress, lanSubnets, lanUrlFrom } from "./lanNet";

export function hubLanUrl(): string | null {
  return lanUrlFrom(os.networkInterfaces(), process.env.HUB_LAN_URL);
}

export function isHomeRequest(req: Pick<Request, "headers">): boolean {
  const ip = req.headers.get("x-real-ip")?.trim() || null;
  const subnets = lanSubnets(os.networkInterfaces(), process.env.LAN_SUBNETS);
  return isHomeAddress(ip, subnets, process.env.NODE_ENV !== "production");
}

export function homeOnly(req: Request): NextResponse | null {
  if (isHomeRequest(req)) return null;
  return NextResponse.json({ error: "lanOnly", lanUrl: hubLanUrl() }, { status: 403 });
}
