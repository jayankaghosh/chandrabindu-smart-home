import QRCode from "qrcode";
import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { gameRoom } from "@/lib/games/hub";
import { homeOnly, hubLanUrl } from "@/lib/lanGuard";

export const dynamic = "force-dynamic";

// Where phones go to join the picked game: the hub's address on the home Wi-Fi with the game's code, as a QR code
// (one SVG path), and as text to type.
export async function GET(req: Request) {
  const denied = homeOnly(req) ?? guard();
  if (denied) return denied;
  const code = gameRoom().code;
  if (!code) return NextResponse.json({ error: "No game is open." }, { status: 409 });
  const lan = hubLanUrl();
  if (!lan) return NextResponse.json({ error: "The hub doesn't know its address on the Wi-Fi." }, { status: 503 });
  const url = `${lan.replace(/\/$/, "")}/play`;
  const { modules } = QRCode.create(`${url}?c=${code}`, { errorCorrectionLevel: "M" });
  let path = "";
  for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return NextResponse.json({ url, code, size: modules.size, path });
}
