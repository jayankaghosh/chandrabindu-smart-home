// Checks the drive's Library/library.json: every path, every detail, and videos nobody listed. On the hub, data/confirmations.json too.
//   node scripts/check-library.mjs /home/joy/shared
import fs from "node:fs";
import { parseConfirmations } from "../lib/confirmations.ts";
import { checkLibrary } from "../lib/driveLibrary.ts";

const root = process.argv[2];
if (!root) {
  console.error("Usage: node scripts/check-library.mjs <the drive's folder>");
  process.exit(2);
}
// People's own folders are private: leave them out.
let users = ["admin"];
try {
  users = users.concat((JSON.parse(fs.readFileSync("data/config.json", "utf8")).users ?? []).map((u) => u.username));
} catch { /* not on the hub */ }
const said = checkLibrary(root, users);
if (fs.existsSync("data/confirmations.json")) said.push(...parseConfirmations(fs.readFileSync("data/confirmations.json", "utf8")).wrong.map((w) => `data/confirmations.json: ${w}`));
console.log(said.length ? said.join("\n") : "The library is complete.");
process.exit(said.length ? 1 : 0);
