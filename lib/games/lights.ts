// The house lights during a game. Whatever a game asks for, one switch changes at most once a second, and over a longer
// time at most half as often as loop protection allows (else a game could lock the whole app). This is the only door from
// a game to the house, so the limit can't be got round by a game, by quitting and starting again, or by a slow switch.
export interface Bulb { deviceId: string; code: string }
interface Deps {
  /** True = on; null = not known, so it is left alone. */
  read(b: Bulb): Promise<boolean | null>;
  /** Checks again that the switch may be touched, then sends. Throws when it may not or can't. */
  send(b: Bulb, on: boolean): Promise<void>;
  limit(): { maxToggles: number; windowSec: number };
}
interface Switch {
  bulb: Bulb;
  /** How it was before the game, and goes back to. */
  home: boolean;
  /** null after a failed send: it may or may not have changed. */
  now: boolean | null;
  todo: boolean[];
  busy: boolean;
  fails: number;
}

const GAP_MS = 1000;
const TRIES = 3;
const keyOf = (b: Bulb) => `${b.deviceId}::${b.code}`;

export class GameLights {
  private deps: Deps;
  /** One entry and one worker per switch, kept from one game to the next: two at once would each count their own second. */
  private switches = new Map<string, Switch>();
  private lent = new Set<string>();
  private changed = new Map<string, number[]>();
  private turn = 0;

  constructor(deps: Deps) {
    this.deps = deps;
  }

  /** Lend these switches to the game, and give back the ones it had: they return to how they were. */
  async use(bulbs: Bulb[]): Promise<void> {
    const turn = ++this.turn;
    for (const k of this.lent) this.ask(this.switches.get(k)!, [this.switches.get(k)!.home]);
    this.lent = new Set();
    await Promise.all(bulbs.map(async (bulb) => {
      const k = keyOf(bulb);
      // Still on its way back from the last game: what it is right now isn't how the house left it.
      if (!this.switches.get(k)?.busy) {
        const on = await this.deps.read(bulb).catch(() => null);
        if (on === null || turn !== this.turn || this.switches.get(k)?.busy) return;
        this.switches.set(k, { bulb, home: on, now: on, todo: [], busy: false, fails: 0 });
      }
      if (turn === this.turn) this.lent.add(k);
    }));
  }

  /** The other way for a moment and back. Asked for again meanwhile, it does nothing. */
  blink(): void {
    for (const k of this.lent) {
      const s = this.switches.get(k)!;
      if (!s.busy) this.ask(s, [!s.home, s.home]);
    }
  }

  private ask(s: Switch, todo: boolean[]): void {
    s.todo = todo;
    if (!s.busy) void this.work(s);
  }

  private async work(s: Switch): Promise<void> {
    const key = keyOf(s.bulb);
    s.busy = true;
    s.fails = 0;
    while (s.todo.length) {
      if (s.todo[0] === s.now) { s.todo.shift(); continue; }
      const wait = this.wait(key);
      if (wait > 0) {
        await new Promise((r) => setTimeout(r, wait));
        continue; // what is wanted may have changed while waiting
      }
      const on = s.todo.shift()!;
      try {
        await this.deps.send(s.bulb, on);
        s.now = on;
      } catch {
        s.now = null;
        s.todo = ++s.fails < TRIES ? [s.home] : [];
      }
      this.note(key);
    }
    s.busy = false;
  }

  private note(key: string): void {
    const windowMs = this.deps.limit().windowSec * 1000;
    const now = Date.now();
    this.changed.set(key, [...(this.changed.get(key) ?? []).filter((t) => now - t < windowMs), now]);
  }

  /** How long until this switch may change again. */
  private wait(key: string): number {
    const { maxToggles, windowSec } = this.deps.limit();
    const now = Date.now();
    const at = (this.changed.get(key) ?? []).filter((t) => now - t < windowSec * 1000);
    if (!at.length) return 0;
    const most = Math.max(1, Math.floor(maxToggles / 2));
    const room = at.length < most ? 0 : at[at.length - most] + windowSec * 1000 - now;
    return Math.max(0, at.at(-1)! + GAP_MS - now, room);
  }
}
