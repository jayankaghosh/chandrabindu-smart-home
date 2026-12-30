import fs from "fs";
import path from "path";
import { writeSafe } from "./writeSafe.ts";
import crypto from "crypto";

// Kept in its own file, not config.json: setPassword() rebuilds config.json
// from a fixed field list, and a backup restore replaces it. The id must
// survive both so native clients keep recognising this hub.
const ID_PATH = path.join(process.cwd(), "data", "hub-id");

/** A random id for this hub, generated once. Lets native clients tell hubs apart. */
export function getHubId(): string {
  try {
    const id = fs.readFileSync(ID_PATH, "utf8").trim();
    if (id) return id;
  } catch {}
  const id = crypto.randomUUID();
  writeSafe(ID_PATH, id);
  return id;
}
