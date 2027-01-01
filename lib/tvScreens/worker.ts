// Runs the Game Nights pages for one TV app, in a thread of its own on the hub: the very pages a browser gets, drawn into
// tree.ts instead of a browser, and sent on as a scene. Started by screens.ts when a TV opens Game Nights, gone when it leaves.
import { parentPort, workerData } from "node:worker_threads";
import { createElement } from "react";
import { El, act, mount } from "./tree";
import { page } from "./layout";
import { make } from "./paint";
import { CAN, draw, type Node } from "./scene";
import { MADE, screen } from "./screen";
import type { FromTv, FromWorker, Say, Spot, ToWorker } from "./talk";

const W = 1280, H = 720;
const send = (m: FromWorker, move: ArrayBuffer[] = []) => parentPort!.postMessage(m, move);
const g = globalThis as any;

// ---- the little of a browser that the pages use

const bus = new EventTarget();
g.window = g;
for (const f of ["addEventListener", "removeEventListener", "dispatchEvent"] as const) g[f] = (bus[f] as any).bind(bus);
g.innerWidth = W; g.innerHeight = H;
g.document = { hidden: false, addEventListener() {}, removeEventListener() {}, querySelector: () => null, body: null };
const kept: Record<string, string> = { ...(workerData.keep ?? {}) };
g.localStorage = { getItem: (k: string) => kept[k] ?? null, setItem(k: string, v: string) { if (kept[k] === v) return; kept[k] = v; say({ keep: { ...kept } }); }, removeItem(k: string) { delete kept[k]; } };
const go = (url: string) => { const u = new URL(url, "http://hub"); g.location.search = u.search; g.location.pathname = u.pathname; };
g.location = { search: "", pathname: "/games", href: "/games", assign: () => say({ leave: 1 }), replace: (url: string) => { go(url); restart(); } };
g.history = { state: { gn: true }, pushState: (_: unknown, __: string, url: string) => go(url), replaceState: (_: unknown, __: string, url: string) => go(url) };
g.IntersectionObserver = class { constructor(private f: (l: unknown[]) => void) {} observe() { this.f([{ isIntersecting: true }]); } disconnect() {} };
g.getComputedStyle = () => ({ overflow: "" });
g.Image = class {};
g.SpeechSynthesisUtterance = class { constructor(public text: string) {} };
g.speechSynthesis = { cancel() {}, speak: (u: { text: string }) => { if (process.env.GAMES_SILENT !== "1") say({ say: u.text }); } };

/** The room's stream and the hub's answers come from the hub itself, a thread away. */
let stream: any = null;
g.EventSource = class {
  static CLOSED = 2; readyState = 1; onmessage: any; onerror: any; private on: Record<string, () => void> = {};
  constructor() { stream = this; send({ listen: true }); }
  addEventListener(n: string, f: () => void) { this.on[n] = f; }
  beat() { this.on.beat?.(); }
  close() { if (stream === this) { stream = null; send({ listen: false }); } }
};
let asks = 0;
const waiting = new Map<number, (r: { ok: boolean; body: unknown }) => void>();
g.fetch = (url: string, init?: { body?: string }) => new Promise((done) => {
  const id = ++asks;
  waiting.set(id, (r) => done({ ok: r.ok, json: async () => r.body }));
  send({ ask: id, path: url.replace("/api/games/", ""), body: init?.body ? JSON.parse(init.body) : null });
});

// ---- drawing

let said: Say = {}, tune: Say["music"], timer: ReturnType<typeof setTimeout> | null = null;
function say(s: Say): void {
  if (s.play && said.play) said.play.push(...s.play); else if (s.quiet) { delete said.play; said.quiet = 1; } else Object.assign(said, s);
  if (s.play && !said.play) said.play = s.play;
  if (s.music !== undefined) said.music = tune = s.music;
  soon();
}
const done = new Set<string>(), fonts = workerData.fonts ? new Set<string>(workerData.fonts) : null;
let sent: Record<string, string> = {}, shown = "", works: Promise<unknown> = Promise.resolve(), fresh = true;
const { tree, draw: render } = mount({ onChange: () => soon(), onFocus: (id) => { screen.focusTo = id; soon(); } });
screen.root = tree.root;
screen.leads = !!workerData.leads;
screen.say = say;
screen.changed = () => soon();
screen.has = (name) => done.has(name);
screen.made = (name, body, type) => { const b = new Uint8Array(body); done.add(name); send({ made: name, body: b, type }, [b.buffer as ArrayBuffer]); };
function soon(): void { timer ??= setTimeout(() => { timer = null; try { update(); } catch (e) { console.error("[tv screens]", e); process.exit(1); } }, 8); } // ends this thread: screens.ts starts it afresh, or tells the TV

/** Every button the arrows can reach, by where it is on the page. Only those of a sheet, while one is open. */
function spots(): Spot[] {
  const out: Spot[] = [];
  let modal: El | null = null;
  const find = (e: El) => { if ("data-modal" in e.props && e.props["data-modal"] !== undefined) modal = e; e.children.forEach(find); };
  find(tree.root);
  const at = (e: El): [number, number] => { let x = 0, y = 0; for (let p: El | null = e; p; p = p.style.position === "absolute" || p.style.position === "fixed" ? (p.kept.holder as El) ?? null : p.parent) { x += p.box?.x ?? 0; y += p.box?.y ?? 0; } return [x, y]; };
  const walk = (e: El, scroll: number | null) => {
    if (e.style.display === "none") return;
    if (CAN(e) && e.box && e.style.visibility !== "hidden") {
      const [x, y] = at(e), has = (k: string) => e.props[k] !== undefined;
      out.push({ id: e.id, x: Math.round(x), y: Math.round(y), w: Math.round(e.box.w), h: Math.round(e.box.h), ...(has("data-first") ? { first: 1 as const } : {}), ...(has("data-last") ? { last: 1 as const } : {}), ...(scroll ? { scroll } : {}), ...(e.props.onFocus ? { tell: 1 as const } : {}) });
    }
    const s = /auto|scroll/.test(e.style["overflow-y"] ?? "") && e.box && e.box.reach > e.box.h + 1 ? e.id : scroll;
    for (const k of e.children) walk(k, s);
  };
  walk(modal ?? tree.root, null);
  return out;
}

function update(): void {
  const now = Date.now();
  page(tree.root, W, H);
  const { nodes, made } = draw(tree.root, now, MADE, fonts), set: Record<string, Node> = {}, del: string[] = [], next: Record<string, string> = {};
  for (const id in nodes) { const s = JSON.stringify(nodes[id]); next[id] = s; if (fresh || sent[id] !== s) set[id] = nodes[id]; }
  if (!fresh) for (const id in sent) if (!(id in next)) del.push(id);
  const focus = { page: screen.page, spots: spots(), ...(screen.focusTo ? { to: screen.focusTo } : {}) }, f = JSON.stringify(focus);
  const out: FromTv = { ...(fresh ? { all: 1 as const } : {}), ...(Object.keys(set).length ? { set } : {}), ...(del.length ? { del } : {}), ...(fresh || f !== shown ? { focus } : {}), ...(fresh && tune !== undefined ? { music: tune } : {}), ...said };
  sent = next; shown = JSON.stringify({ ...focus, to: undefined }); fresh = false; said = {}; screen.focusTo = null;
  const todo = [...made].filter(([name]) => !done.has(name));
  todo.forEach(([name]) => done.add(name));
  if (!todo.length && !Object.keys(out).length) return;
  // The pictures first: a scene never names one that isn't there yet.
  works = works.then(() => Promise.all(todo.map(async ([name, a]) => { try { const { body, type } = await make(a), b = new Uint8Array(body); send({ made: name, body: b, type }, [b.buffer as ArrayBuffer]); } catch (e) { done.delete(name); console.error("[tv screens]", e); } })))
    .then(() => send({ scene: out, at: now }));
}

// ---- what the TV and the hub say

const find = (id: number, e: El = tree.root): El | null => { if (e.id === id) return e; for (const k of e.children) { const f = find(id, k); if (f) return f; } return null; };
/** A press goes to the thing and then to what it is in, as in a browser. */
function press(id: number): void {
  const e = find(id);
  if (!e || e.props.disabled) return;
  let stop = false;
  for (let p: El | null = e; p && !stop; p = p.parent) p.props.onClick?.({ target: e, currentTarget: p, preventDefault() {}, stopPropagation() { stop = true; } });
}
parentPort!.on("message", (m: ToWorker) => {
  if ("event" in m) stream?.onmessage?.({ data: m.event });
  else if ("beat" in m) stream?.beat();
  else if ("answer" in m) { waiting.get(m.answer)?.({ ok: m.ok, body: m.body }); waiting.delete(m.answer); } else if ("again" in m) { fresh = true; soon(); } else if ("forgot" in m) m.forgot.forEach((n) => done.delete(n));
  else if ("press" in m) act(() => press(m.press));
  else if ("focus" in m) act(() => find(m.focus)?.props.onFocus?.({}));
  else if ("back" in m) act(() => screen.back());
});

let turn = 0;
async function restart(): Promise<void> {
  const { default: Host } = await import("@/components/games/Host");
  render(createElement(Host, { key: ++turn, houseName: workerData.houseName ?? "" }));
}
void restart();
