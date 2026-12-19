import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { fetchHomeData } from "@/lib/homeData";
import { parseFetch } from "@/lib/homeDataText";

export const dynamic = "force-dynamic";

// The voice assistant's get_power_data tool: {topic, hours} -> {text}.
// Same data the app's power and usage screens show, which every user can see.
export async function POST(req: Request) {
  const denied = guard();
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const [request] = parseFetch([body]);
  if (!request) return NextResponse.json({ error: "Unknown topic" }, { status: 400 });
  return NextResponse.json({ text: await fetchHomeData(request) });
}
