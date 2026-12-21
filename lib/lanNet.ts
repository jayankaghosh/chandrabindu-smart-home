import type os from "node:os";

type Ifaces = NodeJS.Dict<os.NetworkInterfaceInfo[]>;

const toInt = (ip: string): number | null => {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  let n = 0;
  for (const x of p) {
    if (!/^\d{1,3}$/.test(x) || Number(x) > 255) return null;
    n = n * 256 + Number(x);
  }
  return n;
};

const strip = (ip: string) => ip.replace(/^::ffff:/i, "");

export function parseCidr(s: string): { base: number; bits: number } | null {
  const [ip, b] = s.trim().split("/");
  const n = toInt(ip ?? "");
  const bits = Number(b);
  if (n === null || !/^\d{1,2}$/.test(b ?? "") || bits > 32) return null;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return { base: (n & mask) >>> 0, bits };
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const c = parseCidr(cidr);
  const n = toInt(strip(ip));
  if (!c || n === null) return false;
  const mask = c.bits === 0 ? 0 : (0xffffffff << (32 - c.bits)) >>> 0;
  return ((n & mask) >>> 0) === c.base;
}

const NEVER_HOME = ["127.0.0.0/8", "100.64.0.0/10"];

export function lanSubnets(ifaces: Ifaces, override?: string): string[] {
  const o = (override ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (o.length) return o;
  const out: string[] = [];
  for (const list of Object.values(ifaces)) {
    for (const i of list ?? []) {
      if (i.family !== "IPv4" || i.internal || NEVER_HOME.some((c) => ipInCidr(i.address, c))) continue;
      const mask = toInt(i.netmask);
      const addr = toInt(i.address);
      if (mask === null || addr === null) continue;
      const bits = mask.toString(2).replace(/0/g, "").length;
      const base = (addr & mask) >>> 0;
      out.push(`${[24, 16, 8, 0].map((s) => (base >>> s) & 255).join(".")}/${bits}`);
    }
  }
  return out;
}

export function isHomeAddress(ip: string | null, subnets: string[], dev: boolean): boolean {
  if (!ip) return dev;
  if (NEVER_HOME.some((c) => ipInCidr(ip, c))) return false;
  return subnets.some((c) => ipInCidr(ip, c));
}

export function lanUrlFrom(ifaces: Ifaces, envUrl?: string): string | null {
  if (envUrl?.trim()) return envUrl.trim();
  for (const list of Object.values(ifaces)) {
    for (const i of list ?? []) {
      if (i.family === "IPv4" && !i.internal && !NEVER_HOME.some((c) => ipInCidr(i.address, c))) return `http://${i.address}`;
    }
  }
  return null;
}
