// The pictures the pages use, straight from public/.
import fs from "node:fs";
import path from "node:path";

export const onDisk = (src: string): string | null => {
  const m = /^\/((?:games|background)\/[\w./-]+)$/.exec(src);
  return m && !m[1].includes("..") ? path.join(process.cwd(), "public", m[1]) : null;
};
const seen = new Map<string, [number, number] | null>();
/** How wide and high a webp really is, from its first bytes. */
export function natural(src: string): [number, number] | null {
  let r = seen.get(src);
  if (r !== undefined) return r;
  r = null;
  const file = onDisk(src);
  try {
    if (file) {
      const f = fs.openSync(file, "r"), b = Buffer.alloc(32);
      fs.readSync(f, b, 0, 32, 0);
      fs.closeSync(f);
      const how = b.toString("latin1", 12, 16);
      if (how === "VP8X") r = [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
      else if (how === "VP8L") { const n = b.readUInt32LE(21); r = [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; } else if (how === "VP8 ") r = [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    }
  } catch { /* not there: as if it had no size */ }
  seen.set(src, r);
  return r;
}
