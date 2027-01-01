// The house's side of a game night: the one room, what loads each game, and which lights a game may be lent.
import fs from "fs";
import path from "path";
import QRCode from "qrcode";
import { controlKind } from "../icons";
import { getLoopGuard, isControlProtected, isMainsControl, isRoomLocked, isSuperProtectedControl } from "../config";
import { hubLanUrl } from "../lanGuard";
import { getStatusLocal, setCommandLocal } from "../local";
import { logAction } from "../logger";
import { isChildLock } from "../panelLock";
import { getCatalogDevice, getDeviceRoomId, getModel } from "../store";
import { writeSafe } from "../writeSafe";
import { secure, type Plays } from "./catalog";
import type { Game, GameRecord } from "./engine";
import { GameLights, type Bulb } from "./lights";
import { Room } from "./room";

// Each game's rules are read from disk the first time it is played.
const LOAD: Record<string, () => Promise<{ default: Game }>> = {
  liar: () => import("./liar"),
  tambola: () => import("./tambola"),
  photo: () => import("./photo"),
  bomb: () => import("./bomb"),
  draw: () => import("./draw"),
  close: () => import("./close"),
  ludo: () => import("./ludo"),
  tower: () => import("./tower"),
  mind: () => import("./mind"),
  uno: () => import("./uno"),
  six: () => import("./six"),
  half: () => import("./half"),
  number: () => import("./number"),
  missing: () => import("./missing"),
  antakshari: () => import("./antakshari"),
  woods: () => import("./woods"),
  say: () => import("./say"),
  mime: () => import("./mime"),
  lost: () => import("./lost"),
  alibi: () => import("./alibi"),
  plead: () => import("./plead"),
  who: () => import("./who"),
  fib: () => import("./fib"),
  dare: () => import("./dare"),
  blank: () => import("./blank"),
  advice: () => import("./advice"),
  sing: () => import("./sing"),
};

const untouchable = (deviceId: string, code: string) =>
  isChildLock(code) || isControlProtected(deviceId, code) || isSuperProtectedControl(deviceId, code) || isMainsControl(deviceId, code);

/** Rooms with lights a game may blink: plain on/off lights, nothing protected, no locked rooms. */
export async function lightRooms(): Promise<{ id: string; name: string; bulbs: Bulb[] }[]> {
  const { rooms } = await getModel();
  return rooms
    .filter((r) => !isRoomLocked(r.id))
    .map((r) => ({
      id: r.id,
      name: r.name,
      bulbs: r.devices.filter((d) => !d.bluetooth).flatMap((d) =>
        d.functions
          .filter((f) => f.type === "Boolean" && controlKind(f.name, f.code) === "light" && !untouchable(d.id, f.code))
          .map((f) => ({ deviceId: d.id, code: f.code }))),
    }))
    .filter((r) => r.bulbs.length);
}

/** One thing kept for each game, in a file of its own. */
function shelf<T>(name: string) {
  const file = path.join(process.cwd(), "data", name);
  const all = (): Record<string, T> => {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; }
  };
  return {
    all,
    get: (id: string): T | null => all()[id] ?? null,
    set(id: string, v: T): void {
      try { writeSafe(file, JSON.stringify({ ...all(), [id]: v })); } catch (e) { console.error("[games]", e); }
    },
  };
}

/** What was played, for the choosing page's suggestions. */
const played = shelf<Plays["games"][string] & { people?: number }>("gamePlays.json");
const plays = {
  get(): Plays {
    const { last, ...games } = played.all();
    return { people: last?.people, games };
  },
  add(id: string, people: number): void {
    const at = Date.now();
    played.set(id, { n: (played.get(id)?.n ?? 0) + 1, at });
    played.set("last", { n: 0, at, people });
  },
};

function makeRoom(): Room {
  const lights = new GameLights({
    limit: getLoopGuard,
    async read(b) {
      const device = await getCatalogDevice(b.deviceId);
      const v = device && (await getStatusLocal(device)).find((s) => s.code === b.code)?.value;
      return typeof v === "boolean" ? v : null;
    },
    async send(b, on) {
      // Asked again each time: it may have been protected, or its room locked, since the game began.
      const device = await getCatalogDevice(b.deviceId);
      if (!device || untouchable(b.deviceId, b.code) || isRoomLocked(await getDeviceRoomId(b.deviceId))) throw new Error("not allowed");
      await setCommandLocal(device, [{ code: b.code, value: on }]);
    },
  });
  return new Room({
    load: async (id) => (await LOAD[id]()).default,
    records: shelf<GameRecord>("gameRecords.json"),
    used: shelf<string[]>("gameUsed.json"),
    plays,
    lights: {
      blink: () => lights.blink(),
      async use(roomId) {
        try {
          const room = roomId ? (await lightRooms()).find((r) => r.id === roomId) : undefined;
          if (room) logAction("GAME_LIGHTS", { room: room.name, lights: room.bulbs.length });
          await lights.use(room?.bulbs ?? []);
        } catch (e) {
          console.error("[games]", e);
        }
      },
    },
  });
}

/** One room for the house. On globalThis, because every route is its own bundle. */
export function gameRoom(): Room {
  const g = globalThis as unknown as { __games?: Room };
  return (g.__games ??= makeRoom());
}

/** The cookie that says which player a phone is. Worth nothing outside this game's room. */
export const PLAYER_COOKIE = "gn_player";

/** Where phones go to join the picked game: the hub's address on the home Wi-Fi with the game's code, as a QR code (one SVG path), and as text to type. */
export function joinQr(): { url: string; code: string; size: number; path: string } | { error: string; status: number } {
  const code = gameRoom().code;
  if (!code) return { error: "No game is open.", status: 409 };
  const lan = hubLanUrl();
  if (!lan) return { error: "The hub doesn't know its address on the Wi-Fi.", status: 503 };
  const plain = `${lan.replace(/\/$/, "")}/play`, url = gameRoom().mic ? secure(plain) : plain;
  const { modules } = QRCode.create(`${url}?c=${code}`, { errorCorrectionLevel: "M" });
  let path = "";
  for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { url, code, size: modules.size, path };
}
