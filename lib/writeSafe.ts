import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Replaces a file whole or not at all: a full disk or a power cut halfway leaves
 * the old one as it was. (The gateway has its own copy: device-gateway/src/writeSafe.js.)
 */
export function writeSafe(file: string, text: string, mode?: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  try {
    const fd = fs.openSync(tmp, "w", mode);
    try {
      fs.writeFileSync(fd, text, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}
