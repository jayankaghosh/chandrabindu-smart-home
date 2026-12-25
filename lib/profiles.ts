// What a TV calls each person and the picture they chose, the same on every TV. Kept in data/profiles/<username>.json.
import fs from "node:fs";
import path from "node:path";
import { AVATARS } from "./avatars";

export { AVATARS };

export interface Profile { name: string | null; avatar: string | null }

export const NAME_MAX = 24;

const fileFor = (user: string) =>
  path.join(process.cwd(), "data", "profiles", `${user.toLowerCase().replace(/[^a-z0-9._-]/g, "_").slice(0, 64) || "user"}.json`);

const cleanName = (n: unknown) => (typeof n === "string" ? n.replace(/[\s\p{C}]+/gu, " ").trim() : "");
const isAvatar = (a: unknown): a is string => AVATARS.some((x) => x.id === a);

export function readProfile(user: string): Profile {
  try {
    const d = JSON.parse(fs.readFileSync(fileFor(user), "utf8"));
    return { name: cleanName(d?.name) || null, avatar: isAvatar(d?.avatar) ? d.avatar : null };
  } catch {
    return { name: null, avatar: null };
  }
}

/** Changes the name, the picture or both. Null when there is nothing valid to change. */
export function writeProfile(user: string, change: { name?: unknown; avatar?: unknown }): Profile | null {
  const next = readProfile(user);
  if (change.name === undefined && change.avatar === undefined) return null;
  if (change.name !== undefined) {
    const name = cleanName(change.name);
    if (!name || name.length > NAME_MAX) return null;
    next.name = name;
  }
  if (change.avatar !== undefined) {
    if (!isAvatar(change.avatar)) return null;
    next.avatar = change.avatar;
  }
  const file = fileFor(user);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(next));
  fs.renameSync(`${file}.tmp`, file);
  return next;
}
