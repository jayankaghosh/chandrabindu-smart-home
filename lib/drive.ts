import fs from "node:fs";
import { DrivePathError, ownerOf } from "./drivePaths.ts";

export const driveRoot = (): string | null => process.env.DRIVE_ROOT?.trim() || null;

/** enabled = DRIVE_ROOT is set; connected = it is a folder with something visible in it (an unmounted disk is empty). */
export function driveStatus(): { enabled: boolean; connected: boolean } {
  const root = driveRoot();
  if (!root) return { enabled: false, connected: false };
  try {
    const any = fs.readdirSync(root).some((n) => !n.startsWith("."));
    return { enabled: true, connected: any };
  } catch {
    return { enabled: true, connected: false };
  }
}

/** One new file or folder name: a single, visible path segment. */
export function cleanName(raw: unknown): string {
  const n = typeof raw === "string" ? raw.trim() : "";
  if (!n || n === "." || n === ".." || /[/\\\0]/.test(n) || n.startsWith(".")) throw new DrivePathError("Bad name", 400);
  return n;
}

export function contentDisposition(kind: "inline" | "attachment", name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const star = encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${star}`;
}

/** The root and each user's top-level folder can't be renamed, moved or deleted by anyone. */
export const isStructural = (rel: string, users: string[]): boolean =>
  !rel || (!rel.includes("/") && ownerOf(rel, users) !== "house");
