// Every page of the app has an address, and the address alone says which page shows. Next.js keeps usePathname() in step
// with these history calls without asking the server again.
import type { Screen } from "./sleek/nav";

export type TheatrePage = "home" | "search" | "films" | "series" | "show" | "play";
export type Place = Screen | { k: "goodnight" } | { k: "theatre"; page: TheatrePage };
export type DriveFolder = { scope: "mine" | "others" | "theatre"; path: string };

const SECTIONS: Record<string, Exclude<Screen["k"], "home" | "room" | "drive"> | "goodnight"> = {
  favourites: "favourites", rooms: "rooms", tvs: "tvs", routines: "routines", automations: "automations", shortcuts: "shortcuts", "switch-groups": "switchGroups",
  schedules: "schedules", usage: "usage", screensaver: "screensaver", insights: "insights", voice: "voice", learn: "learn", "nearby-share": "share", goodnight: "goodnight",
};
/** How many folders of a path are only where its scope starts: Drive/<person>, Drive, Theatre. */
export const DRIVE_DEPTH = { mine: 2, others: 1, theatre: 1 };
/** "shared" is what addresses called "others" before. */
const driveScope = (s?: string): DriveFolder["scope"] | null =>
  s === undefined || s === "mine" ? "mine" : s === "others" || s === "shared" ? "others" : s === "theatre" ? "theatre" : null;
const THEATRE: TheatrePage[] = ["search", "films", "series", "show", "play"];

const parts = (pathname: string): string[] | null => {
  try {
    return pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
};

/** The page an address names, or null when there is no such page. */
export function readPlace(pathname: string): Place | null {
  const p = parts(pathname);
  if (!p) return null;
  const [first, second] = p;
  // "/" is the first screen, Home Control or Drive (StartScreen.tsx); HomeRoot shows it before asking for a page.
  if (!first || (first === "home" && p.length === 1)) return { k: "home" };
  if (first === "drive") return driveScope(second) ? { k: "drive" } : null;
  if (p.length > 2) return null;
  if (first === "theatre") {
    const page = second === undefined ? "home" : THEATRE.find((t) => t === second);
    return page ? { k: "theatre", page } : null;
  }
  if (second !== undefined) return first === "rooms" ? { k: "room", roomId: second } : null;
  return Object.hasOwn(SECTIONS, first) ? ({ k: SECTIONS[first] } as Place) : null;
}

/** The Drive folder an address names; null for any other page. */
export function readDrive(pathname: string): DriveFolder | null {
  const p = parts(pathname);
  return p?.[0] === "drive" ? { scope: driveScope(p[1]) ?? "mine", path: p.slice(2).join("/") } : null;
}

export function placeUrl(s: Screen | { k: "goodnight" }): string {
  if (s.k === "home") return "/home";
  if (s.k === "room") return `/rooms/${encodeURIComponent(s.roomId)}`;
  return `/${s.k === "drive" ? "drive" : Object.keys(SECTIONS).find((slug) => SECTIONS[slug] === s.k)}`;
}
export const driveUrl = (scope: DriveFolder["scope"], path: string) => ["/drive", scope, ...path.split("/").filter(Boolean).map(encodeURIComponent)].join("/");
/**
 * What an address calls a file or series, so its name isn't in the address: 14 letters and digits, the same every time for
 * the same path. Not a secret: whoever knows the exact path can work it out, and the hub still decides who may open it.
 */
export function fileKey(path: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < path.length; i++) {
    const c = path.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  const mix = (x: number, y: number) => Math.imul(x ^ (x >>> 16), 2246822507) ^ Math.imul(y ^ (y >>> 13), 3266489909);
  const text = (x: number) => (x >>> 0).toString(36).padStart(7, "0");
  return text(mix(a, b)) + text(mix(b, a));
}
/** `path` is that of the film or series it is about. */
export const theatreUrl = (page: TheatrePage, path?: string) => `/theatre${page === "home" ? "" : `/${page}`}${path === undefined ? "" : `?v=${fileKey(path)}`}`;

/** One level up: a room's list, the folder around, or home. */
export function parentOf(pathname: string): string {
  if (readPlace(pathname)?.k === "room") return "/rooms";
  const d = readDrive(pathname);
  if (!d) return "/home";
  const up = d.path.split("/").slice(0, -1), depth = DRIVE_DEPTH[d.scope];
  return up.length < depth ? "/home" : driveUrl(d.scope, up.length > depth ? up.join("/") : "");
}

/** The page a TV's sign-in QR opens (app/link). */
export const LINK_PAGE = /^\/link\/[\w-]{22}$/;
/** Where to go after signing in: a page of this app and nothing else. */
export function safeNext(v: string | null | undefined): string {
  if (!v || !/^\/(?![/\\])/.test(v)) return "/";
  try {
    const u = new URL(v, "http://hub");
    return u.origin === "http://hub" && (readPlace(u.pathname) || LINK_PAGE.test(u.pathname) || u.pathname === "/games") ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}
export const signInUrl = (url: string) => (url === "/" ? "/login" : `/login?${new URLSearchParams({ next: url })}`);

const here = () => location.pathname + location.search;
let home = "/home";
/** The home page last shown: what is under Theatre and Goodnight, and where Settings goes back to. */
export const homeUrl = () => home;
/** Where Theatre's "Home Control" goes: the page of the house it was opened over, never the Drive. */
export const controlUrl = () => (readDrive(home) ? "/home" : home);
export const setHomeUrl = (url: string) => { home = url; };

/** Open a page. The browser's Back returns from it. */
export function go(url: string) {
  if (url !== here()) history.pushState({ from: here() }, "", url);
}
/** Change the address without a step to go back over. */
export function swap(url: string) {
  if (url !== here()) history.replaceState({ from: history.state?.from }, "", url);
}
let left = 0;
const stepBack = () => {
  // Going back takes a moment: a second press meanwhile must not go back twice.
  if (Date.now() - left < 400) return;
  left = Date.now();
  history.back();
};
/** Close what was opened over a page: back to where it was opened, or to `parent` when it was opened by its address. */
export const leave = (parent: string) => (history.state?.from ? stepBack() : swap(parent));
/** One level up, which is the same as Back when that is where this page was opened from. */
export const up = (parent: string) => (history.state?.from === parent ? stepBack() : go(parent));
/** The Back button of a page: one level up, or back to Theatre when its menu opened the page. */
export const back = (parent: string) => (history.state?.from?.startsWith("/theatre") ? stepBack() : up(parent));
