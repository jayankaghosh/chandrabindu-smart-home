// Theatre's data: the drive's films and series, likes, and where this person left things.
// What the pages show is worked out by the TV app's own code (@tv/drive), so the web and the TVs always agree.
import { useCallback, useEffect, useState } from "react";
import { AI_SEARCH, allParts, LIBRARY_FILE, LIBRARY_MAX_BYTES, NO_TASTE, parseLibrary, withFound, type DriveCard, type Found, type Library, type Places, type Taste } from "@tv/drive/library";
import { createPlaceSync } from "@tv/drive/placeSync";
import { artwork, type DriveEntry } from "@tv/drive/titles";
import { call, DriveError, fileUrl, thumbUrl } from "../drive/driveApi";

export type Drive = { library: Library };

const videos = () => allParts((offset) => call(`/api/drive/search?scope=theatre&own=1&q=&kind=video&limit=1000&offset=${offset}`));

async function loadDrive(): Promise<Drive> {
  const [text, video] = await Promise.all([
    // Without the library the films still show, by their file names.
    fetch(fileUrl(LIBRARY_FILE), { cache: "no-store", headers: { Range: `bytes=0-${LIBRARY_MAX_BYTES - 1}` } }).then((r) => (r.ok ? r.text() : null), () => null),
    videos(),
  ]);
  return { library: parseLibrary(text, video) };
}

export function useDrive() {
  const [drive, setDrive] = useState<Drive | null>(null);
  const [error, setError] = useState<DriveError | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    loadDrive().then(
      (d) => live && setDrive(d),
      (e) => live && setError(e instanceof DriveError ? e : new DriveError("The hub isn't answering", 0)),
    );
    return () => { live = false; };
  }, [attempt]);
  /** Asks the hub's AI what fits; the library then finds it too. */
  const askAi = useCallback(async (q: string) => {
    const found = await call<Found>(AI_SEARCH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q }) });
    setDrive((d) => d && { ...d, library: withFound(d.library, found) });
    return found;
  }, []);
  return { drive, error, askAi, retry: () => setAttempt((a) => a + 1) };
}

const TASTE = "/api/drive/taste";

/** Likes, dislikes and what the hub suggests from them. */
export function useTaste() {
  const [taste, setTaste] = useState<Taste>(NO_TASTE);
  useEffect(() => {
    let live = true;
    const read = async (wait: boolean): Promise<void> => {
      const t = await call<Taste & { due?: boolean }>(wait ? `${TASTE}?wait=1` : TASTE);
      if (!live) return;
      // Only the titles to look for are new in the second answer; a rating given meanwhile stays.
      setTaste((now) => (wait ? { ...now, wanted: t.wanted } : { ...NO_TASTE, ...t }));
      if (t.due && !wait) return read(true);
    };
    read(false).catch(() => {});
    return () => { live = false; };
  }, []);
  /** 1 likes it, -1 dislikes it, 0 takes that back. */
  const rate = useCallback(async (id: string, rating: number) => {
    const t = await call<Taste>(TASTE, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, rating }) });
    // The rows stay as they are until Theatre is opened again.
    setTaste((now) => ({ ...t, rows: now.rows, best: now.best }));
  }, []);
  return { taste, rate };
}

/** localStorage, or nothing where the browser blocks it. */
export const store = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string | null) {
    try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* full or blocked: only the place is lost */ }
  },
};

export const filmKey = (user: string, path: string) => `theatre-film:${user}|${path}`;
export const seriesKey = (user: string, id: string) => `theatre-series:${user}|${id}`;

/** Where this person left the films, episodes and series, as this browser knows it. */
export function readPlaces(user: string): Places {
  const under = (prefix: string) => {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        if (k.startsWith(prefix)) out[k.slice(prefix.length)] = localStorage.getItem(k)!;
      }
    } catch { /* blocked */ }
    return out;
  };
  return { films: under(filmKey(user, "")), series: under(seriesKey(user, "")) };
}

const KEYS = { films: filmKey, series: seriesKey };
const shared = createPlaceSync({
  read: (w) => readPlaces(w.username),
  write: (w, kind, key, value) => store.set(KEYS[kind](w.username, key), value),
  send: (_w, places) => call<Places>("/api/drive/places", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(places), signal: AbortSignal.timeout(2500) }),
});
/** The latest places from every device of theirs. */
export const syncPlaces = (username: string) => shared.sync({ hubId: "", username });
/** Several at once, and the hub hears of it now. */
export const savePlaces = (username: string, places: Places) => shared.saveAll({ hubId: "", username }, places).then(() => syncPlaces(username));
export const savePlace = (username: string, kind: keyof Places, key: string, value: string) => shared.save({ hubId: "", username }, kind, key, value);

const folders = new Map<string, Promise<DriveEntry[]>>();
/** A folder's files, listed once a visit. */
export function folder(path: string): Promise<DriveEntry[]> {
  let f = folders.get(path);
  if (!f) {
    f = call<{ entries: DriveEntry[] }>(`/api/drive/list?${new URLSearchParams({ scope: "shared", path })}`).then((r) => r.entries);
    f.catch(() => folders.delete(path));
    folders.set(path, f);
  }
  return f;
}
export const forgetFolders = () => folders.clear();

const wide = (path: string) => `${thumbUrl(path)}&size=backdrop`;
export const frameUrl = (path: string, sec: number, whole = false) => `/api/drive/frame?${new URLSearchParams({ path, t: String(sec), ...(whole && { size: "screen" }) })}`;

/** A card's pictures, best first. The library names them; a video it doesn't list may have its own beside it. */
export function usePictures(card: DriveCard | null, shape: "tall" | "lying" | "screen"): string[] {
  const { entry, series, episode, wanted } = card ?? {};
  const { poster, backdrop } = series ?? entry ?? {};
  const known = !entry || !!wanted || entry.kind !== "video" || !!poster || !!backdrop;
  const dir = series ? series.folder : entry?.parent ?? "", name = series ? "" : entry?.name ?? "";
  const [found, setFound] = useState<{ poster?: string; backdrop?: string } | null>(null);
  useEffect(() => {
    setFound(null);
    if (known) return;
    let live = true;
    folder(dir).then(
      (l) => {
        // A flattened listing can hold deeper shared items; only siblings count.
        const a = artwork(name, l.filter((f) => f.parent === dir));
        if (live) setFound({ poster: a.poster?.path, backdrop: a.backdrop?.path });
      },
      () => live && setFound({}),
    );
    return () => { live = false; };
  }, [known, dir, name]);
  if (!entry || wanted) return [];
  const art = known ? { poster, backdrop: backdrop ?? poster } : found;
  if (!art) return [];
  const own = shape === "tall" ? art.poster : art.backdrop ?? art.poster;
  const mine = own ? [shape === "screen" ? wide(own) : thumbUrl(own), fileUrl(own)] : [];
  const frame = entry.kind === "text" ? [] : [shape === "screen" ? wide(entry.path) : thumbUrl(entry.path)];
  return episode ? [...frame, ...mine] : [...mine, ...frame];
}

/** Reads part of a film for the MKV reader (@tv/drive/mkv). A hub that can't be reached says so, as the reader waits for it. */
export const bytesOf = (path: string) => async (at: number, n: number, signal?: AbortSignal) => {
  try {
    const r = await fetch(fileUrl(path), { headers: { Range: `bytes=${at}-${at + n - 1}` }, signal });
    const size = Number(r.headers.get("content-range")?.split("/")[1]);
    if (r.status !== 206 || !size) throw new DriveError("Couldn't read this film", r.status);
    return { bytes: new Uint8Array(await r.arrayBuffer()), size };
  } catch (e) {
    if (e instanceof DriveError || signal?.aborted) throw e;
    throw Object.assign(new Error("The hub isn't answering"), { kind: "unreachable" });
  }
};
