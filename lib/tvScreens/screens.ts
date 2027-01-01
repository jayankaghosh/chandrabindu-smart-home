// The hub's side of Game Nights on the TV apps: starts the thread that draws a TV's pages (worker.ts), passes on what the
// room, the pages and the TV say to each other, and keeps the pictures and sounds that were made.
import path from "node:path";
import { Worker } from "node:worker_threads";
import { gameRoom, joinQr, lightRooms } from "../games/hub";
import type { FromTv, FromWorker, ToWorker } from "./talk";

/** A TV that lost its Wi-Fi for a moment finds its page as it was. */
const HOLD_MS = 25_000, QUIET_MS = 25_000, GONE_MS = 60_000, MOST = 4, ROOM_FOR = 96 * 1024 * 1024;

interface Made { body: Uint8Array; type: string }
class Shelf {
  private all = new Map<string, Made>();
  private size = 0;
  get(name: string): Made | undefined {
    const m = this.all.get(name);
    if (m) { this.all.delete(name); this.all.set(name, m); }
    return m;
  }
  /** Returns what had to go to make room. */
  put(name: string, m: Made): string[] {
    const gone: string[] = [], old = this.all.get(name);
    if (old) { this.size -= old.body.byteLength; this.all.delete(name); }
    this.all.set(name, m);
    this.size += m.body.byteLength;
    for (const [n, x] of this.all) { if (this.size <= ROOM_FOR) break; this.all.delete(n); this.size -= x.body.byteLength; gone.push(n); }
    return gone;
  }
}

class Screen {
  out: ((m: FromTv & { failed?: 1 }) => void) | null = null;
  private worker!: Worker;
  private detach: (() => void) | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private leaving: ReturnType<typeof setTimeout> | null = null;
  private born = 0;
  private over = false;
  private heardAt = 0;
  private cut = () => {};
  constructor(readonly id: string, private keep: Record<string, string>, private fonts: string[] | null, private leads: boolean, private houseName: string, private all: Screens) { this.start(); }

  private start(): void {
    this.born = Date.now();
    const w = (this.worker = new Worker(path.join(process.cwd(), ".next/tv-screens/worker.mjs"), { workerData: { keep: this.keep, fonts: this.fonts, leads: this.leads, houseName: this.houseName }, resourceLimits: { maxOldGenerationSizeMb: 256 } }));
    w.on("message", (m: FromWorker) => { if (w === this.worker) void this.heard(m).catch((e) => console.error("[tv screens]", e)); });
    w.on("error", (e) => console.error("[tv screens]", e));
    w.on("exit", () => {
      if (this.over || w !== this.worker) return;
      this.listen(false);
      // Once is bad luck. Again at once is a page that can't be drawn.
      if (Date.now() - this.born > 10_000) this.start(); else { this.out?.({ failed: 1 }); this.close(); }
    });
  }
  tell(m: ToWorker): void { this.worker.postMessage(m); }

  private listen(on: boolean): void {
    this.detach?.();
    if (this.beat) clearInterval(this.beat);
    this.detach = this.beat = null;
    if (!on) return;
    this.detach = gameRoom().attach({ host: true }, (json) => this.tell({ event: json }));
    // The page answers a beat by saying the TV is there. Without power it isn't, however open the line looks.
    this.beat = setInterval(() => {
      const quiet = Date.now() - this.heardAt;
      if (quiet < QUIET_MS) this.tell({ beat: 1 }); else if (quiet > GONE_MS) this.cut();
    }, 10_000);
  }
  /** The TV said something. */
  here(): void { this.heardAt = Date.now(); }
  private async heard(m: FromWorker): Promise<void> {
    if (this.over) return;
    if ("scene" in m) { if (m.scene.keep) this.keep = m.scene.keep; return this.out?.({ ...m.scene, now: Date.now() }); }
    if ("made" in m) return this.all.keepMade(m.made, { body: m.body, type: m.type });
    if ("listen" in m) return this.listen(m.listen);
    let ok = true, body: unknown = null;
    if (m.path === "host") { const wrong = await gameRoom().host(m.body); ok = !wrong; body = wrong ? { error: wrong } : { ok: true }; } else if (m.path === "qr") { const q = joinQr(); ok = !("error" in q); body = q; } else if (m.path === "lights") body = { rooms: (await lightRooms()).map((r) => ({ id: r.id, name: r.name, lights: r.bulbs.length })) };
    else ok = false;
    this.tell({ answer: m.ask, ok, body });
  }

  /** A TV looks at this screen until what is returned is called. `cut` ends the line of one that is gone. */
  show(out: Screen["out"], cut: () => void): () => void {
    if (this.leaving) clearTimeout(this.leaving);
    this.leaving = null;
    this.out = out;
    this.cut = cut;
    this.here();
    this.tell({ again: 1 });
    return () => {
      if (this.out !== out) return;
      this.out = null;
      this.leaving = setTimeout(() => this.close(), HOLD_MS);
    };
  }
  close(): void {
    this.over = true;
    this.listen(false);
    this.all.drop(this);
    void this.worker.terminate();
  }
}

class Screens {
  private open = new Map<string, Screen>();
  private shelf = new Shelf();
  /** The screen a TV had, or a new one. null: too many at once. */
  get(id: string, keep: Record<string, string>, fonts: string[] | null, leads: boolean, houseName: string): Screen | null {
    let s = this.open.get(id);
    if (s) return s;
    if (this.open.size >= MOST) { const idle = [...this.open.values()].find((x) => !x.out); if (!idle) return null; idle.close(); }
    this.open.set(id, (s = new Screen(id, keep, fonts, leads, houseName, this)));
    return s;
  }
  find(id: string): Screen | undefined { return this.open.get(id); }
  drop(s: Screen): void { if (this.open.get(s.id) === s) this.open.delete(s.id); }
  keepMade(name: string, m: Made): void { const gone = this.shelf.put(name, m); if (gone.length) for (const s of this.open.values()) s.tell({ forgot: gone }); }
  made(name: string): Made | undefined { return this.shelf.get(name); }
}

/** On globalThis, because every route is its own bundle. */
export function tvScreens(): Screens {
  const g = globalThis as unknown as { __tvScreens?: Screens };
  return (g.__tvScreens ??= new Screens());
}
