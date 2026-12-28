import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { listRooms } from "@/lib/store";
import { chooseSet, sets } from "@/lib/tvSets";
import { listTvs } from "@/lib/tvs";

export const dynamic = "force-dynamic";

const WORKS = "Can be controlled", DOESNT = "Not supported";
const gone = () => NextResponse.json({ error: "That TV isn't linked any more." }, { status: 404 });

/** GET: the TV sets this stick could be plugged into, each checked. Takes a few seconds. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const tvs = listTvs(await listRooms()), tv = tvs.find((t) => t.id === params.id);
  if (!tv) return gone();
  const found = await sets.find(tvs.map((t) => t.id));
  return NextResponse.json({
    choices: [
      ...found.map((s) => ({ id: s.ip, name: s.name, detail: s.brand ? WORKS : DOESNT, works: !!s.brand })),
      { id: "none", name: "My TV isn't here", detail: "Only TVs that are on and on this Wi-Fi are listed", works: false },
      ...(tv.kind === "vega-tv" ? [] : [{ id: "self", name: "It is a TV by itself", detail: "No stick or box: the app runs on the TV", works: true }]),
    ],
  });
}

/** PUT {choice}: one of those. A set is looked for and checked again, never taken from the request. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const denied = guard({ admin: true });
  if (denied) return denied;
  const choice = (await req.json().catch(() => null))?.choice;
  const rooms = await listRooms(), tvs = listTvs(rooms), tv = tvs.find((t) => t.id === params.id);
  if (!tv) return gone();
  if (choice === "none") chooseSet(tv.id, { name: "" });
  else if (choice === "self" && tv.kind !== "vega-tv") chooseSet(tv.id, "self");
  else {
    const set = (await sets.find(tvs.map((t) => t.id))).find((s) => s.ip === choice);
    if (!set) return NextResponse.json({ error: "That TV didn't answer. Is it on?" }, { status: 400 });
    chooseSet(tv.id, set);
  }
  return NextResponse.json({ tv: listTvs(rooms).find((t) => t.id === tv.id) });
}
