// The TV sets that TV sticks are plugged into. A stick can't pass volume, mute and power on to its set, so the hub sends
// those to the set itself. An admin picks the set from what is found on the network, and each one is checked first: only
// Samsung can be controlled so far, over its own remote protocol (a WebSocket on port 8002). Another brand needs a check in
// `check` and its own way to press a key in `pressSet`.
import crypto from "node:crypto";
import dgram from "node:dgram";
import fs from "node:fs";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import type { Duplex } from "node:stream";
import { TvError } from "./tvError";

/** A set found on the network. Without a brand it can't be controlled. */
export interface FoundSet { ip: string; name: string; model: string; brand?: "samsung"; mac?: string }
/** data/tvSets.json, by the stick's address. The token is a secret: the TV gives it out when someone chooses Allow. */
type TvSet = { name: string; self?: boolean } | Samsung;
interface Samsung { name: string; brand: "samsung"; ip: string; mac: string; port?: number; token?: string }

const SAMSUNG: Record<string, string> = { volumeUp: "KEY_VOLUP", volumeDown: "KEY_VOLDOWN", mute: "KEY_MUTE", power: "KEY_POWER" };
const FILE = () => path.join(process.cwd(), "data", "tvSets.json");

/** Changed by the tests. The phone apps wait 25 seconds for an answer. */
export const sets = { allowMs: 6000, wakeMs: 10_000, wake: wakeOnLan, search, samsungInfoPort: 8001, find: findSets };

function read(): Record<string, TvSet> {
  try {
    return JSON.parse(fs.readFileSync(FILE(), "utf8")) ?? {};
  } catch {
    return {};
  }
}

const isSamsung = (s: TvSet | undefined): s is Samsung => !!s && "brand" in s && s.brand === "samsung";

function write(all: Record<string, TvSet>) {
  fs.writeFileSync(`${FILE()}.tmp`, JSON.stringify(all, null, 2), { mode: 0o600 });
  fs.renameSync(`${FILE()}.tmp`, FILE());
}

function saveToken(stick: string, token: string | undefined) {
  const all = read(), set = all[stick];
  if (!isSamsung(set) || set.token === token) return;
  set.token = token;
  write(all);
}

/** The set someone chose for a stick, and whether its volume, mute and power can be pressed. Null before anyone has. */
export const setOf = (stick: string): { name: string; works: boolean } | null => {
  const s = read()[stick];
  return s ? { name: s.name, works: isSamsung(s) || !!s.self } : null;
};

/** Remembers the set a stick is plugged into. "self": the device takes those keys itself. No name: the set wasn't found. */
export function chooseSet(stick: string, set: FoundSet | { name: "" } | "self") {
  const all = read(), old = all[stick];
  if (set === "self") all[stick] = { name: "", self: true };
  else if ("brand" in set && set.brand && set.mac) {
    const token = isSamsung(old) && old.mac === set.mac ? old.token : undefined;
    all[stick] = { name: set.name, brand: set.brand, ip: set.ip, mac: set.mac, token };
  } else all[stick] = { name: set.name };
  lines.get(stick)?.ready.then((s) => s.destroy(), () => {});
  lines.delete(stick);
  write(all);
}

/** Asks everything on the home network that plays video to say where it describes itself (SSDP). */
function search(): Promise<{ ip: string; location: string }[]> {
  return new Promise((resolve) => {
    const found: { ip: string; location: string }[] = [];
    const s = dgram.createSocket("udp4");
    const done = () => { try { s.close(); } catch {} resolve(found); };
    s.on("error", done);
    s.on("message", (m, from) => {
      const location = /^location:\s*(\S+)/im.exec(m.toString())?.[1];
      if (location) found.push({ ip: from.address, location });
    });
    s.bind(() => {
      for (const st of ["urn:schemas-upnp-org:device:MediaRenderer:1", "urn:dial-multiscreen-org:service:dial:1", "urn:lge-com:service:webos-second-screen:1"])
        s.send(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`, 1900, "239.255.255.250");
      setTimeout(done, 3500);
    });
  });
}

const get = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "error" });
  if (!r.ok) throw new Error(String(r.status));
  return r;
};

/** Which brand's remote a set takes, if it is one of ours. */
async function check(ip: string): Promise<Pick<FoundSet, "brand" | "mac">> {
  try {
    const { device } = await (await get(`http://${ip}:${sets.samsungInfoPort}/api/v2/`)).json();
    if (device?.type === "Samsung SmartTV" && String(device.TokenAuthSupport) === "true" && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(device.wifiMac)) return { brand: "samsung", mac: device.wifiMac };
  } catch {}
  return {};
}

/** The TV sets switched on at home, without the addresses in `not` (the sticks themselves). */
export async function findSets(not: string[]): Promise<FoundSet[]> {
  const at = new Map<string, string>();
  // A device describes itself at its own address; one that names another would have the hub fetch it.
  for (const { ip, location } of await sets.search()) if (!not.includes(ip) && URL.canParse(location) && new URL(location).hostname === ip) at.set(ip, location);
  const all = await Promise.all([...at].map(async ([ip, location]) => {
    const xml = await get(location).then((r) => r.text()).catch(() => "");
    const tag = (t: string) => (new RegExp(`<${t}>([^<]*)<`, "i").exec(xml)?.[1] ?? "").replace(/&amp;/g, "&").trim().slice(0, 80);
    const model = tag("modelName");
    return { ip, name: tag("friendlyName").replace(/^\[TV\]\s*/i, "") || model || ip, model, ...(await check(ip)) };
  }));
  return all.sort((a, b) => Number(!!b.brand) - Number(!!a.brand) || a.name.localeCompare(b.name));
}

/** One WebSocket frame. A client's must be masked. */
function frame(op: number, text: string | Buffer): Buffer {
  const body = Buffer.from(text), mask = crypto.randomBytes(4);
  const head = body.length < 126 ? [0x80 | op, 0x80 | body.length] : [0x80 | op, 0x80 | 126, body.length >> 8, body.length & 255];
  return Buffer.concat([Buffer.from(head), mask, body.map((b, i) => b ^ mask[i % 4])]);
}

type Line = { ready: Promise<Duplex> };
const lines = new Map<string, Line>();

/** The open connection to a set, kept a minute after its last key so that holding volume isn't slow. */
function connect(stick: string, set: Samsung): Line {
  const open = lines.get(stick);
  if (open) return open;
  const query = new URLSearchParams({ name: Buffer.from("Chandrabindu").toString("base64"), ...(set.token && { token: set.token }) });
  const line = {} as Line;
  const drop = () => { if (lines.get(stick) === line) lines.delete(stick); };
  line.ready = new Promise<Duplex>((resolve, reject) => {
    const req = https.request({
      host: set.ip, port: set.port ?? 8002, path: `/api/v2/channels/samsung.remote.control?${query}`, timeout: 4000, agent: false,
      // Every Samsung TV signs its own certificate, so there is nothing to check it against.
      rejectUnauthorized: false,
      headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64") },
    });
    const off = () => reject(new TvError("The TV can't be reached. Is it on?"));
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", off);
    req.on("response", (r) => { r.resume(); off(); });
    req.on("upgrade", (_res, sock: net.Socket, first) => {
      let got: Buffer = Buffer.alloc(0);
      const hear = (d: Buffer) => {
        got = Buffer.concat([got, d]);
        while (got.length >= 2) {
          const op = got[0] & 15;
          let size = got[1] & 127, at = 2;
          if (size === 126) { if (got.length < 4) return; size = got.readUInt16BE(2); at = 4; }
          // The TV never says this much.
          else if (size === 127) return void sock.destroy();
          if (got.length < at + size) return;
          const body = got.subarray(at, at + size);
          got = got.subarray(at + size);
          if (op === 8) return void sock.destroy();
          if (op === 9) sock.write(frame(10, body));
          if (op !== 1) continue;
          let said: { event?: string; data?: { token?: string | number } };
          try { said = JSON.parse(body.toString()); } catch { continue; }
          if (said.event === "ms.channel.connect") {
            if (said.data?.token) saveToken(stick, String(said.data.token));
            resolve(sock);
          } else if (said.event === "ms.channel.unauthorized") {
            // Without its old token the next press makes the TV ask again.
            saveToken(stick, undefined);
            reject(new TvError("The TV refused the remote. Allow Chandrabindu in the TV's settings: General, External Device Manager, Device Connection Manager."));
            sock.destroy();
          }
        }
      };
      sock.setTimeout(60_000, () => sock.destroy());
      sock.on("error", () => {});
      sock.on("close", () => { drop(); off(); });
      sock.on("data", hear);
      if (first.length) hear(first);
    });
    req.end();
  });
  line.ready.catch(drop);
  lines.set(stick, line);
  return line;
}

/** The packet that switches on a sleeping device, to everything on the home network. */
function wakeOnLan(mac: string) {
  const packet = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(Buffer.from(mac.replace(/[^0-9a-f]/gi, ""), "hex"))]);
  const s = dgram.createSocket("udp4");
  s.on("error", () => s.close());
  s.bind(() => { s.setBroadcast(true); s.send(packet, 9, "255.255.255.255", () => s.close()); });
}

const answers = (set: Samsung) =>
  new Promise<boolean>((resolve) => {
    const s = net.connect({ host: set.ip, port: set.port ?? 8002, timeout: 1500 });
    const say = (yes: boolean) => { s.destroy(); resolve(yes); };
    s.on("connect", () => say(true)).on("timeout", () => say(false)).on("error", () => say(false));
  });

export const isSetKey = (key: string) => Object.hasOwn(SAMSUNG, key);

/** Presses a key on the set a stick is plugged into. False when the key is the stick's own, or its set can't be controlled. */
export async function pressSet(stick: string, key: string): Promise<boolean> {
  const name = SAMSUNG[key], set = read()[stick];
  if (!name || !isSamsung(set)) return false;
  if (key === "power" && !(await answers(set))) {
    sets.wake(set.mac);
    for (const end = Date.now() + sets.wakeMs; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (await answers(set)) return true;
    throw new TvError("The TV didn't wake up. Turn it on with its own remote.");
  }
  let timer: NodeJS.Timeout | undefined;
  const slow = new Promise<never>((_, no) => { timer = setTimeout(() => no(new TvError("Choose Allow on the TV's screen, then try again.")), sets.allowMs); });
  const sock = await Promise.race([connect(stick, set).ready, slow]).finally(() => clearTimeout(timer));
  sock.write(frame(1, JSON.stringify({ method: "ms.remote.control", params: { Cmd: "Click", DataOfCmd: name, Option: "false", TypeOfRemote: "SendRemoteKey" } })));
  return true;
}
