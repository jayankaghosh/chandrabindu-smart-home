// "Search with AI" in the Theatre: which of the library's films and series fit what someone typed, by what the AI knows
// about each (its actors, director, story). The words are then kept on those titles in library.json, as `found`, so the
// ordinary search finds them by itself from then on. Nothing shows `found`.
import fs from "node:fs";
import path from "node:path";
import type { ChatMessage } from "./ai.ts";
import { LIBRARY_FILE, LIBRARY_MAX_BYTES, readLibrary, type LibraryItem } from "./driveLibrary.ts";

/** `words` are what was typed and, when the AI named it differently, the right name ("nolen", "christopher nolan"). */
export interface Found { ids: string[]; words: string[] }
type Ask = (q: ChatMessage[]) => Promise<string>;

export const MAX_QUERY = 60;
/** Titles in one question. */
const PART = 400;
/** The answers here are longer, so fewer at a time. */
const CHECKED = 25;
/** The searches kept on one title; the oldest go first. */
const MAX_FOUND = 50;

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

const label = (x: LibraryItem) => `${x.title}${x.year ? ` (${x.year})` : ""}${x.episodes.length ? " [series]" : ""}`;
/** No paths. The keywords name most directors and lead actors, which keeps the AI from inventing them. */
const numbered = (items: LibraryItem[]) => items.map((x, i) => `${i + 1}. ${label(x)}${x.keywords.length ? `: ${x.keywords.join(", ")}` : ""}`).join("\n");
const KNOWN = "After each title is what is already known of it: true, but not complete. ";

/** Small models invent roles, so a title counts only once `checks` has agreed. These two find what is worth checking: from the list, and from memory. */
export const fromList = (q: string, items: LibraryItem[]): ChatMessage[] => [
  {
    role: "system",
    content: "You search someone's own films and series. Given what they typed and a numbered list of titles, pick every title that fits: actors, director, " +
      "writer, composer, characters, story, setting, mood, studio, awards. The typing may be misspelled. For a person, pick only titles they really worked on. " +
      `${KNOWN}Also use what you know yourself. Answer with JSON only: {"name":"the person or thing they meant, spelled right",` +
      '"items":[{"n":1,"why":"for a person: their exact role in that title, else the fact that fits, in a few words"}]}, with an empty list when none fits.',
  },
  { role: "user", content: `Typed: ${JSON.stringify(q)}\n\n${numbered(items)}` },
];
export const fromMemory = (q: string): ChatMessage[] => [
  {
    role: "system",
    content: "Someone searches for films and series. If they typed a person (maybe misspelled), list every film and series that person really acted in, directed, " +
      'wrote or scored, small parts too, up to 80. Otherwise list the best known ones that fit, up to 40. Answer with JSON only: {"titles":["Title"]}',
  },
  { role: "user", content: q },
];
export const checks = (meant: string, items: LibraryItem[]): ChatMessage[] => [
  {
    role: "system",
    content: `Check a film search strictly. ${KNOWN}For each, first recall its cast and makers, or the facts that bear on the search, then say if the search truly ` +
      "fits. A person fits only if they really acted in, directed, wrote or scored that title. Many of these are wrong. Answer with JSON only: " +
      '{"checks":[{"n":1,"facts":"for a person: the main cast and director, and this person\'s role or none","fits":true}]}',
  },
  { role: "user", content: `Search: ${JSON.stringify(meant)}\n\n${numbered(items)}` },
];

/** The list under `key`. Throws when the answer can't be read, so a broken one never counts as "nothing fits". */
function read(raw: string, key: string): { list: any[]; name: string } {
  const o = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  if (!Array.isArray(o?.[key])) throw new Error("the AI's answer can't be read");
  return { list: o[key], name: typeof o.name === "string" ? plain(o.name).slice(0, MAX_QUERY) : "" };
}

const same = (s: string) => s.toLowerCase().replace(/\(\d+\)/, "").replace(/^\s*(the|a|an)\s+/, "").replace(/[^\p{L}\p{N}]+/gu, "");
const parts = <T>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** The library with `words` kept on the titles in `ids` and taken off all others. Everything else stays as it was. */
export function mark(text: string, { ids, words }: Found): string {
  const body = text.replace(/^\uFEFF/, "");
  const o = JSON.parse(body);
  const fits = new Set(ids);
  const each = (list: unknown, key: string) => {
    for (const x of Array.isArray(list) ? list : []) {
      if (!x || typeof x !== "object") continue;
      const was: unknown[] = Array.isArray(x.found) ? x.found : [];
      const now = [...was.filter((w) => !words.includes(w as string)), ...(fits.has(String(x[key]).trim()) ? words : [])].slice(-MAX_FOUND);
      if (now.length) x.found = now;
      else delete x.found;
    }
  };
  each(o.films, "file");
  each(o.series, "folder");
  return JSON.stringify(o, null, /^\s*\{\r?\n([ \t]+)/.exec(body)?.[1]) + (body.endsWith("\n") ? "\n" : "");
}

/** Read and written in one go, so two searches at once can't lose each other's words. */
function save(root: string, found: Found): void {
  const file = path.join(root, LIBRARY_FILE), tmp = path.join(path.dirname(file), ".library.json.tmp");
  const text = mark(fs.readFileSync(file, "utf8"), found);
  if (Buffer.byteLength(text) > LIBRARY_MAX_BYTES) throw new Error("the library would be too big for the TVs");
  fs.writeFileSync(tmp, text, { mode: fs.statSync(file).mode });
  fs.renameSync(tmp, file);
}

async function run(root: string, q: string, ask: Ask): Promise<Found> {
  const library = readLibrary(root);
  if (!library.length) return { ids: [], words: [q] };
  const [memory, ...lists] = await Promise.all([
    ask(fromMemory(q)).then((raw) => new Set(read(raw, "titles").list.map((t) => same(String(t))))),
    ...parts(library, PART).map(async (p) => {
      const { list, name } = read(await ask(fromList(q, p)), "items");
      return { name, picked: list.flatMap((x) => p[Number(x?.n) - 1] ?? []) };
    }),
  ]);
  const picked = new Set(lists.flatMap((l) => l.picked));
  const maybe = library.filter((x) => picked.has(x) || memory.has(same(x.title)));
  const name = lists.find((l) => l.picked.length && l.name)?.name;
  const checked = await Promise.all(parts(maybe, CHECKED).map(async (p) =>
    read(await ask(checks(name || q, p)), "checks").list.flatMap((x) => (x?.fits === true && p[Number(x.n) - 1]?.id) || [])));
  const ids = [...new Set(checked.flat())];
  const found = { ids, words: [...new Set([q, ...(name ? [name] : [])])] };
  // Nothing found leaves what an earlier search kept.
  if (ids.length) {
    try { save(root, found); } catch (e) { console.error("[drive] keeping an AI search failed:", (e as Error).message); }
  }
  return found;
}

const running = new Map<string, Promise<Found>>();

/** Asks the AI anew each time; the same search from two screens at once is asked once. */
export function aiSearch(root: string, typed: string, ask: Ask): Promise<Found> {
  const q = plain(typed);
  let job = running.get(q);
  if (!job) running.set(q, (job = run(root, q, ask).finally(() => running.delete(q))));
  return job;
}
/** Searches being asked right now. */
export const asking = () => running.size;
