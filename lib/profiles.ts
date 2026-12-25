// What a TV calls each person, the picture they chose and how they read the time, the same on every device. Kept in data/profiles/<username>.json.
import fs from "node:fs";
import path from "node:path";
import { AVATARS } from "./avatars";

export { AVATARS };

export interface Profile { name: string | null; avatar: string | null; timeFormat: "12" | "24" }

export const NAME_MAX = 24;

const fileFor = (user: string) =>
  path.join(process.cwd(), "data", "profiles", `${user.toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, 64) || "user"}.json`);

const cleanName = (n: unknown) => (typeof n === "string" ? n.replace(/[\s\p{C}]+/gu, " ").trim() : "");
const isAvatar = (a: unknown): a is string => AVATARS.some((x) => x.id === a);

export function readProfile(user: string): Profile {
  try {
    const d = JSON.parse(fs.readFileSync(fileFor(user), "utf8"));
    return { name: cleanName(d?.name) || null, avatar: isAvatar(d?.avatar) ? d.avatar : null, timeFormat: d?.timeFormat === "24" ? "24" : "12" };
  } catch {
    return { name: null, avatar: null, timeFormat: "12" };
  }
}

/** Changes the name, the picture, the time format or several. Null when there is nothing valid to change. */
export function writeProfile(user: string, change: { name?: unknown; avatar?: unknown; timeFormat?: unknown }): Profile | null {
  const next = readProfile(user);
  if (change.name === undefined && change.avatar === undefined && change.timeFormat === undefined) return null;
  if (change.name !== undefined) {
    const name = cleanName(change.name);
    if (!name || name.length > NAME_MAX) return null;
    next.name = name;
  }
  if (change.avatar !== undefined) {
    if (!isAvatar(change.avatar)) return null;
    next.avatar = change.avatar;
  }
  if (change.timeFormat !== undefined) {
    if (change.timeFormat !== "12" && change.timeFormat !== "24") return null;
    next.timeFormat = change.timeFormat;
  }
  const file = fileFor(user);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(next));
  fs.renameSync(`${file}.tmp`, file);
  return next;
}
