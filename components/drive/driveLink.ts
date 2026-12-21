import { parseDriveLink, type Scope } from "./driveApi";

const KEY = "drive-link";

/** Remember a `?drive=` link (it must survive the sign-in page) and strip it from the address bar. */
export function stashDriveLink(): void {
  const v = new URLSearchParams(location.search).get("drive");
  if (v === null) return;
  if (parseDriveLink(v)) sessionStorage.setItem(KEY, v);
  const u = new URL(location.href);
  u.searchParams.delete("drive");
  history.replaceState(null, "", u.pathname + u.search + u.hash);
}

/** The scope and folder a link asked for, once; null when there is none. */
export function takeDriveLink(): { scope: Scope; path: string } | null {
  stashDriveLink();
  const v = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return parseDriveLink(v);
}
