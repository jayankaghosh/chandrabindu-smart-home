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
/** The searches kept on one title; the oldest go first. */
const MAX_FOUND = 50;

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Titles and years only. */
export function question(q: string, items: LibraryItem[]): ChatMessage[] {
  const line = (x: LibraryItem, i: number) => `${i + 1}. ${x.title}${x.year ? ` (${x.year})` : ""}${x.episodes.length ? " [series]" : ""}`;
  return [
    {
      role: "system",
      content: "You search someone's own films and series. Given what they typed and a numbered list of titles, pick every title that fits, by what you know " +
        "of each: actors, director, writer, composer, characters, story, setting, mood, studio, awards. The typing may be misspelled. For a person, pick only " +
        "titles they really worked on. Leave out any you are not sure of. " +
        'Answer with JSON only: {"name":"the person or thing they meant, spelled right","items":[1,2]}, with an empty list when none fits.',
    },
    { role: "user", content: `Typed: ${JSON.stringify(q)}\n\n${items.map(line).join("\n")}` },
  ];
}

/** Throws when the answer can't be read, so a broken one never counts as "nothing fits". */
function parse(raw: string, items: LibraryItem[]): { name: string; ids: string[] } {
  const o = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  if (!Array.isArray(o?.items)) throw new Error("the AI's answer can't be read");
  const ids = o.items.flatMap((n: unknown) => items[Number(n) - 1]?.id ?? []);
  return { name: typeof o.name === "string" ? plain(o.name).slice(0, MAX_QUERY) : "", ids: [...new Set<string>(ids)] };
}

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
  const parts = Array.from({ length: Math.ceil(library.length / PART) }, (_, i) => library.slice(i * PART, (i + 1) * PART));
  const answers = await Promise.all(parts.map(async (p) => parse(await ask(question(q, p)), p)));
  const ids = answers.flatMap((a) => a.ids);
  const name = answers.find((a) => a.ids.length && a.name)?.name;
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
