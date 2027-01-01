// The one room of a game night: who is here, which game is on, and what each screen may see. All in memory: only a
// house record goes to disk. People belong to one game: each game picked has its own code to scan, and when it is stopped everyone is let
// out and their selfies are gone. Screens only draw what they are sent and send back taps; the rules, clocks
// and secrets stay here.
import crypto from "node:crypto";
import { gameInfo, keepOf, type Plays } from "./catalog.ts";
import type { Act, Ctx, Game, GameRecord } from "./engine.ts";

interface Photo { type: string; bytes: Buffer }
interface Player { id: string; token: string; name: string; photo?: Photo; rev: number; wave?: { what: string; n: number }; /** Said they are 18 or older. */ grown?: boolean }
type Who = { host: true } | { player: string | null; code?: string };
type Screen = { who: Who; send: (json: string) => void; last: string; fed?: { id: string; n: number } };
interface Playing { id: string; game: Game; state: unknown; ids: string[]; finished: boolean; paused: boolean; pausedAt: number; lobby?: boolean; short?: string; photos: Map<string, Photo>; clock?: Clock }
interface Clock { type: string; endsAt: number; left: number; timer?: ReturnType<typeof setTimeout> }
interface Deps { load(id: string): Promise<Game>; lights: { use(roomId: string | null): unknown; blink(): void }; records?: { get(game: string): GameRecord | null; set(game: string, r: GameRecord): void }; used?: { get(game: string): string[] | null; set(game: string, list: string[]): void }; plays?: { get(): Plays; add(game: string, people: number): void } }
export type HostAsk = { do: string; game?: unknown; id?: unknown; type?: unknown; data?: unknown; room?: unknown; how?: unknown; on?: unknown };

const MAX_PEOPLE = 40;
const MAX_SCREENS = 100;
const MAX_PHOTO = 300_000;
/** Photos kept in one game, at about 100 KB each. */
const MAX_PHOTOS = 60;
const NAME_MAX = 16;
const FLUSH_MS = 20;
/** A TV page that reloads is back well within this. */
const AWAY_MS = 8_000;
const ENDS_MS = 20_000;
/** The TV's page answers the hub's beat every 10 seconds. A laptop that slept or lost its Wi-Fi leaves a stream that looks open. */
const SILENT_MS = 25_000;
export const WAVES = ["laugh", "clap", "heart", "party"];

const cleanName = (n: unknown) => (typeof n === "string" ? [...n.normalize("NFKC").replace(/[\s\p{C}]+/gu, " ").trim()].slice(0, NAME_MAX).join("").trim() : "");

/** A small JPEG, which is what the phone makes of the selfie. Nothing else is kept or served. */
function readPhoto(v: unknown): Photo | null {
  const m = typeof v === "string" && v.length <= MAX_PHOTO ? /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(v) : null;
  const bytes = m && Buffer.from(m[1], "base64");
  return bytes && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? { type: "image/jpeg", bytes } : null;
}

export class Room {
  private deps: Deps;
  private people = new Map<string, Player>();
  private screens = new Set<Screen>();
  private picked: string | null = null;
  /** What a phone needs to join the picked game: in the QR code, or typed. */
  code: string | null = null;
  private lastCode: string | null = null;
  private away = false;
  /** Here, but not in the next game: tapped by the host, or came when it was full. */
  private out = new Set<string>();
  /** The next game, or the one being played, is with the 18+ cards. Only ever switched on by the host, for this game. */
  private adult = false;
  private playing: Playing | null = null;
  private starting = false;
  private lightsRoom: string | null = null;
  private oops = false;
  private flushing?: ReturnType<typeof setTimeout>;
  private waiting?: ReturnType<typeof setTimeout>;
  private silent?: ReturnType<typeof setTimeout>;

  constructor(deps: Deps) {
    this.deps = deps;
  }

  // ---- people

  /** With the key of someone already here, changes their name or selfie. */
  join(ask: { name?: unknown; photo?: unknown; code?: unknown }, token?: string): { token: string } | { error: string } {
    const me = this.people.get(this.idOf(token) ?? "");
    if (!me && !this.codeOk(ask.code)) return { error: "That game is over. Scan the new code on the TV." };
    const name = cleanName(ask.name);
    if (!name) return { error: "What should we call you?" };
    const photo = ask.photo === undefined || ask.photo === null ? undefined : readPhoto(ask.photo);
    if (photo === null) return { error: "That photo didn't work. Try another one." };
    if ([...this.people.values()].some((p) => p !== me && p.name.toLowerCase() === name.toLowerCase())) return { error: `Someone here is already called ${name}` };
    if (me) {
      me.name = name;
      if (photo) { me.photo = photo; me.rev++; }
      this.changed();
      return { token: me.token };
    }
    if (this.people.size >= MAX_PEOPLE) return { error: "The room is full." };
    const p: Player = { id: crypto.randomBytes(6).toString("base64url"), token: crypto.randomBytes(24).toString("base64url"), name, photo, rev: photo ? 1 : 0 };
    const max = gameInfo(this.picked)?.max;
    if (max && this.inNext().length >= max) this.out.add(p.id);
    this.people.set(p.id, p);
    const g = this.playing;
    if (g && !g.finished && gameInfo(g.id)?.late) {
      g.ids = [...g.ids, p.id];
      this.run({ by: "come", id: p.id });
    }
    this.changed();
    return { token: p.token };
  }

  private codeOk(code: unknown): boolean {
    return this.code !== null && code === this.code;
  }

  idOf(token: string | undefined): string | undefined {
    if (!token) return undefined;
    const given = Buffer.from(token);
    for (const p of this.people.values()) {
      const real = Buffer.from(p.token);
      if (given.length === real.length && crypto.timingSafeEqual(given, real)) return p.id;
    }
    return undefined;
  }

  /** This phone sees nothing of an 18+ game until its owner has said they are old enough. */
  private asks(p: Player): boolean {
    return this.adult && !p.grown;
  }

  photo(id: string) {
    return this.people.get(id)?.photo ?? this.playing?.photos.get(id);
  }

  /** The picked game needs the phones' microphones. */
  get mic(): boolean {
    return !!gameInfo(this.picked)?.mic;
  }

  /** The game being played asks for photos, so a tap may carry one. */
  get takesPhotos(): boolean {
    return !!gameInfo(this.playing?.id)?.photos;
  }

  /** Without this many the game is over, so a game's own rules never see fewer. */
  private tooFew(g: Playing, n: number): boolean {
    return n < keepOf(gameInfo(g.id)!);
  }

  leave(id: string): void {
    const name = this.people.get(id)?.name;
    if (!this.people.delete(id)) return;
    this.out.delete(id);
    const g = this.playing;
    if (g?.ids.includes(id)) {
      g.ids = g.ids.filter((x) => x !== id);
      if (!g.finished && this.tooFew(g, g.ids.length)) {
        this.stop(g);
        g.finished = true;
        g.paused = false;
        g.short = name;
      } else if (!g.finished) this.run({ by: "gone", id });
    }
    this.changed();
  }

  /** A tap on a player's phone. */
  act(id: string, a: { type?: unknown; data?: unknown }): void {
    const p = this.people.get(id);
    if (!p || typeof a.type !== "string") return;
    if (a.type === "wave") {
      if (!WAVES.includes(String(a.data))) return;
      p.wave = { what: String(a.data), n: (p.wave?.n ?? 0) + 1 };
      return this.changed();
    }
    if (a.type === "grown") {
      p.grown = true;
      return this.changed();
    }
    const g = this.playing;
    if (!g || g.paused || g.finished || !g.ids.includes(id) || this.asks(p)) return;
    let data = a.data;
    const sent = (data as { photo?: unknown } | null | undefined)?.photo;
    if (sent !== undefined) {
      // The game only ever sees the name the photo is kept under.
      const photo = this.takesPhotos && g.photos.size < MAX_PHOTOS ? readPhoto(sent) : null;
      if (!photo) return;
      const key = crypto.randomBytes(9).toString("base64url");
      g.photos.set(key, photo);
      data = { ...(data as object), photo: key };
    }
    this.run({ by: "player", id, type: a.type, data });
  }

  // ---- the host's remote. Returns what is wrong in plain words, or null.

  async host(a: HostAsk): Promise<string | null> {
    const g = this.playing;
    const id = typeof a.id === "string" ? a.id : "";
    switch (a.do) {
      case "here":
        this.hostIsBack();
        this.silent = setTimeout(() => this.hostIsGone(0), SILENT_MS);
        this.silent.unref?.();
        break;
      case "pick": {
        const info = gameInfo(a.game);
        if (!info || (g && !g.finished)) return "That game can't be opened now.";
        this.shelf();
        this.picked = info.id;
        do this.code = String(crypto.randomInt(1000, 10_000)); while (this.code === this.lastCode);
        this.lastCode = this.code;
        break;
      }
      case "start":
        return this.start(a.how);
      case "sit":
        if (!this.people.has(id)) break;
        if (!this.out.delete(id)) this.out.add(id);
        break;
      case "adult":
        if (gameInfo(this.picked)?.adult && (!g || g.lobby)) this.adult = a.on === true;
        break;
      case "remove":
        this.leave(id);
        break;
      case "lobby":
        // Between rounds, to let more people in. The finished game stays, for its scores.
        if (g?.finished) g.lobby = true;
        break;
      case "pause":
        this.pause();
        break;
      case "resume":
        if (g?.paused) {
          g.paused = false;
          this.run({ by: "back", ms: Date.now() - g.pausedAt });
          if (g.clock) this.after(g, Math.max(500, g.clock.left), g.clock.type);
        }
        break;
      case "quit":
        this.shelf();
        break;
      case "lights":
        this.lightsRoom = typeof a.room === "string" ? a.room : null;
        if (g && !g.finished) void this.deps.lights.use(this.lightsRoom);
        break;
      case "act":
        if (g && !g.paused && !g.finished && typeof a.type === "string") this.run({ by: "host", type: a.type, data: a.data });
        break;
      default:
        return "Unknown request";
    }
    this.changed();
    return null;
  }

  private pause(): void {
    const g = this.playing;
    if (!g || g.finished || g.paused) return;
    g.paused = true;
    g.pausedAt = Date.now();
    if (g.clock) { clearTimeout(g.clock.timer); g.clock.left = g.clock.endsAt - Date.now(); }
  }

  private inNext(): string[] {
    return [...this.people.keys()].filter((id) => !this.out.has(id));
  }

  private async start(how?: unknown): Promise<string | null> {
    const info = gameInfo(this.picked);
    const last = this.playing;
    if (!info || this.starting || (last && !last.finished)) return "That game can't be started now.";
    this.starting = true;
    try {
      const game = last?.game ?? (await this.deps.load(info.id));
      if (this.picked !== info.id || this.playing !== last) return "That game can't be started now.";
      const ids = this.inNext();
      if (ids.length < info.min) return `${info.name} needs ${info.min} ${info.min === 1 ? "player" : "players"}.`;
      if (info.max && ids.length > info.max) return `Only ${info.max} can play ${info.name}. Tap someone to let them sit this one out.`;
      const young = info.adult ? ids.map((id) => this.people.get(id)!).filter((p) => this.asks(p)) : [];
      if (young.length) return `${young.map((p) => p.name).join(", ")} still ${young.length > 1 ? "have" : "has"} to say they are 18 or older.`;
      const g: Playing = { id: info.id, game, state: undefined, ids, finished: false, paused: false, pausedAt: 0, photos: new Map() };
      this.playing = g;
      this.oops = false;
      this.deps.plays?.add(info.id, ids.length);
      void this.deps.lights.use(this.lightsRoom);
      this.guard(() => { g.state = game.start(this.ctx(g), last?.state as never, info.adult ? { ...(how as object | undefined), adult: this.adult } : how); });
    } catch (e) {
      console.error("[games]", e);
      return "That game didn't open. Try again.";
    } finally {
      this.starting = false;
    }
    this.changed();
    return null;
  }

  // ---- the game

  private run(a: Act): void {
    const g = this.playing;
    if (g) this.guard(() => g.game.act(g.state, a, this.ctx(g)));
    this.changed();
  }

  /** A mistake in one game must not take the night down with it. */
  private guard(f: () => void): void {
    try {
      f();
    } catch (e) {
      console.error("[games]", e);
      if (this.playing) { this.stop(this.playing); void this.deps.lights.use(null); }
      this.playing = null;
      this.oops = true;
      this.changed();
    }
  }

  private ctx(g: Playing): Ctx {
    return {
      players: g.ids,
      name: (id) => this.people.get(id)?.name ?? "Someone",
      after: (ms, type) => this.after(g, ms, type),
      stop: () => this.stop(g),
      finish: () => { this.stop(g); g.finished = true; },
      now: Date.now,
      drop: (photo) => void g.photos.delete(photo),
      record: () => this.deps.records?.get(g.id) ?? null,
      keep: (r) => this.deps.records?.set(g.id, r),
      used: () => this.deps.used?.get(g.id) ?? [],
      use: (list) => this.deps.used?.set(g.id, list),
      random: Math.random,
      shuffle: (list) => {
        const l = [...list];
        for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
        return l;
      },
      blink: () => this.deps.lights.blink(),
    };
  }

  private after(g: Playing, ms: number, type: string): void {
    this.stop(g);
    const timer = setTimeout(() => {
      if (this.playing !== g || g.paused) return;
      g.clock = undefined;
      this.run({ by: "clock", type });
    }, ms);
    g.clock = { type, endsAt: Date.now() + ms, left: ms, timer };
  }

  private stop(g: Playing): void {
    clearTimeout(g.clock?.timer);
    g.clock = undefined;
  }

  /** Back to the shelf. The game, its clock, everyone in it and their selfies are let go. */
  private shelf(): void {
    if (this.playing) {
      this.stop(this.playing);
      void this.deps.lights.use(null);
    }
    this.playing = null;
    this.picked = null;
    this.code = null;
    this.oops = false;
    this.adult = false;
    this.people.clear();
    this.out.clear();
  }

  private hostIsBack(): void {
    clearTimeout(this.waiting);
    clearTimeout(this.silent);
    this.waiting = undefined;
    this.away = false;
  }

  /** The TV was switched off or its page closed: hold the game for it a moment, then let everyone go. */
  private hostIsGone(after = AWAY_MS): void {
    clearTimeout(this.waiting);
    clearTimeout(this.silent);
    this.waiting = setTimeout(() => {
      this.away = true;
      this.pause();
      this.changed();
      this.waiting = setTimeout(() => {
        this.hostIsBack();
        this.shelf();
        this.lightsRoom = null;
        this.changed();
      }, ENDS_MS);
      this.waiting.unref?.();
    }, after);
    this.waiting.unref?.();
  }

  // ---- screens

  /** `send` gets the whole picture for this screen now and after every change to it. Null when there are too many screens. */
  attach(who: Who, send: (json: string) => void): (() => void) | null {
    if (this.screens.size >= MAX_SCREENS) return null;
    const s: Screen = { who, send, last: "" };
    this.screens.add(s);
    if ("host" in who) this.hostIsBack();
    this.changed();
    this.show(s);
    return () => {
      if (!this.screens.delete(s)) return;
      if ("host" in who && ![...this.screens].some((x) => "host" in x.who)) this.hostIsGone();
      this.changed();
    };
  }

  private changed(): void {
    this.flushing ??= setTimeout(() => {
      this.flushing = undefined;
      for (const s of [...this.screens]) this.show(s);
    }, FLUSH_MS);
  }

  private show(s: Screen): void {
    let json = "", feed = "";
    this.guard(() => {
      json = JSON.stringify("host" in s.who ? this.tv() : this.phone(s.who.player, s.who.code));
      const g = this.playing, id = "host" in s.who ? null : s.who.player;
      if (!g || g.lobby || g.short || !("host" in s.who || g.ids.includes(id!))) return;
      const f = g.game.feed?.(g.state, id);
      if (!f) return;
      const same = s.fed?.id === f.id, from = same ? s.fed!.n : 0;
      if (same && from === f.items.length) return;
      feed = `"feed":${JSON.stringify({ id: f.id, from, items: f.items.slice(from) })},`;
      s.fed = { id: f.id, n: f.items.length };
    });
    if (!json || (json === s.last && !feed)) return;
    s.last = json;
    // Each screen works out the clock from the difference between `now` and its own time.
    s.send(`{"now":${Date.now()},${feed}${json.slice(1)}`);
  }

  private shared() {
    const g = this.playing;
    return {
      phase: g && !g.lobby ? "playing" : this.picked ? "lobby" : "shelf",
      game: this.picked,
      finished: !!g?.finished && !g.lobby,
      short: (!g?.lobby && g?.short) || null,
      paused: !!g?.paused,
      adult: this.adult,
      endsAt: g?.clock ? (g.paused ? null : g.clock.endsAt) : null,
    };
  }

  private card(p: Player) {
    return { id: p.id, name: p.name, photo: p.rev };
  }

  private tv() {
    const g = this.playing;
    const on = new Set([...this.screens].map((s) => ("player" in s.who ? s.who.player : null)));
    return {
      ...this.shared(),
      players: [...this.people.values()].map((p) => ({ ...this.card(p), on: on.has(p.id), out: this.out.has(p.id), wave: p.wave, asked: this.asks(p) })),
      code: this.code,
      lights: this.lightsRoom,
      oops: this.oops,
      ...(this.picked ? {} : { plays: this.deps.plays?.get() }),
      view: g && !g.lobby && !g.short ? g.game.tv(g.state, this.ctx(g)) : null,
    };
  }

  private phone(id: string | null, code?: string) {
    const me = this.people.get(id ?? "");
    if (!me) return { ...this.shared(), away: this.away, codeOk: this.codeOk(code), me: null, asks: false, playing: false, endsIt: false, players: [], view: null };
    const g = this.playing?.lobby ? null : this.playing;
    const playing = !!g?.ids.includes(me.id);
    return {
      ...this.shared(),
      away: this.away,
      codeOk: true,
      me: this.card(me),
      asks: this.asks(me),
      playing: g ? playing : !this.out.has(me.id),
      endsIt: !!g && playing && !g.finished && this.tooFew(g, g.ids.length - 1),
      players: [...this.people.values()].map((p) => this.card(p)),
      view: g && playing && !g.short && !this.asks(me) ? g.game.phone(g.state, me.id, this.ctx(g)) : null,
    };
  }
}
