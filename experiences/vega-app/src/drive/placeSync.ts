// Keeps one person's places the same on every TV and browser, through the hub. Each keeps its own copy, so a film still
// resumes when the hub can't be asked. No React Native in here: the web's Theatre uses it too.
import {Places} from './library';

export type Person = {hubId: string; username: string};
type Io<P extends Person> = {
  read(who: P): Places | Promise<Places>;
  write(who: P, kind: keyof Places, key: string, value: string): unknown;
  /** To the hub, which answers with the latest of everything. */
  send(who: P, places: Places): Promise<Places>;
};

const KINDS = ['films', 'series'] as const;
/** While a film plays the hub hears of it this often. */
export const SEND_EVERY_MS = 30000;
/** A film and its series are saved one after the other: they go together. */
const GATHER_MS = 1000;

/** What to take over from the hub: all but what changed here since it was sent. */
export function news(sent: Record<string, string>, now: Record<string, string>, answer: Record<string, string>): [string, string][] {
  return Object.entries(answer).filter(([k, v]) => typeof v === 'string' && now[k] === sent[k] && now[k] !== v);
}

export function createPlaceSync<P extends Person>(io: Io<P>) {
  let waiting: {who: P; places: Places} | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = 0;

  const exchange = async (who: P, sent: Places) => {
    const answer = await io.send(who, sent);
    const now = await io.read(who);
    for (const kind of KINDS) for (const [k, v] of news(sent[kind], now[kind], answer[kind] ?? {})) await io.write(who, kind, k, v);
  };
  const flush = () => {
    timer = null;
    last = Date.now();
    const w = waiting;
    waiting = null;
    // The next sync sends what didn't get through.
    if (w) exchange(w.who, w.places).catch(() => {});
  };

  const save = async (who: P, kind: keyof Places, key: string, value: string): Promise<void> => {
    if (waiting?.who.hubId !== who.hubId || waiting.who.username !== who.username) waiting = {who, places: {films: {}, series: {}}};
    waiting.who = who;
    waiting.places[kind][key] = value;
    timer ??= setTimeout(flush, Math.max(GATHER_MS, last + SEND_EVERY_MS - Date.now()));
    await io.write(who, kind, key, value);
  };

  return {
    /** This person's latest places, or the ones kept here when the hub doesn't answer. */
    async sync(who: P): Promise<Places> {
      try {
        await exchange(who, await io.read(who));
      } catch {
        // An older hub, or none.
      }
      return io.read(who);
    },
    save,
    /** Several at once. */
    saveAll: (who: P, places: Places) => Promise.all(KINDS.flatMap(kind => Object.entries(places[kind]).map(([k, v]) => save(who, kind, k, v)))),
  };
}
