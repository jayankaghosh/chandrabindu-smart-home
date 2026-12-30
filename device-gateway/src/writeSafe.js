// Replaces a file whole or not at all: a full disk or a power cut halfway leaves
// the old one as it was. Same as the app's lib/writeSafe.ts.
const crypto = require("crypto");
const fs = require("fs");

function writeSafe(file, text, mode) {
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

module.exports = { writeSafe };
