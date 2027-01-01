// What React draws into on the hub, in place of a web page: plain things with a tag, their properties and what is in them.
import createReconciler from "react-reconciler";
import { DefaultEventPriority } from "react-reconciler/constants";
import type { ReactNode } from "react";
import type { Box } from "./layout";
import type { Style } from "./css";

export interface Txt { text: string; parent: El | null; id: number }
export class El {
  parent: El | null = null;
  kids: (El | Txt)[] = [];
  classes = new Set<string>();
  /** Worked out anew each time the page is laid out. */
  style: Style = {};
  box: Box | null = null;
  /** What is kept from one drawing to the next, for things that move (scene.ts). */
  kept: Record<string, unknown> = {};
  constructor(readonly id: number, readonly tag: string, public props: Record<string, any>, private tree: Tree) {
    this.set(props);
  }
  set(props: Record<string, any>): void {
    this.props = props;
    this.classes = new Set(String(props.className ?? "").split(/\s+/).filter(Boolean));
  }
  // The little of a page's own things that the pages call themselves.
  get children(): El[] { return this.kids.filter((k): k is El => k instanceof El); }
  focus(): void { this.tree.onFocus?.(this.id); }
  scrollIntoView(): void {}
}
export interface Tree { root: El; onFocus?: (id: number) => void; onChange: () => void }

let ids = 0;
const place = (p: El, c: El | Txt, before?: El | Txt) => {
  const was = p.kids.indexOf(c);
  if (was >= 0) p.kids.splice(was, 1);
  const at = before ? p.kids.indexOf(before) : -1;
  if (at >= 0) p.kids.splice(at, 0, c); else p.kids.push(c);
  c.parent = p;
};
const drop = (p: El, c: El | Txt) => { const i = p.kids.indexOf(c); if (i >= 0) p.kids.splice(i, 1); c.parent = null; };

const none = () => {};
type Thing = El | Txt;
const how = {
  supportsMutation: true, supportsPersistence: false, supportsHydration: false, isPrimaryRenderer: true, noTimeout: -1,
  scheduleTimeout: setTimeout, cancelTimeout: clearTimeout, supportsMicrotasks: true, scheduleMicrotask: queueMicrotask,
  getRootHostContext: () => ({}), getChildHostContext: (c: object) => c, getPublicInstance: (i: Thing) => i as El,
  prepareForCommit: () => null, resetAfterCommit: (t: Tree) => t.onChange(), preparePortalMount: none,
  createInstance: (tag: string, props: Record<string, any>, tree: Tree) => new El(++ids, tag, props, tree),
  createTextInstance: (text: string) => ({ text, parent: null, id: ++ids }),
  appendInitialChild: (p: El, c: Thing) => place(p, c), finalizeInitialChildren: () => false, shouldSetTextContent: () => false,
  appendChild: (p: El, c: Thing) => place(p, c), appendChildToContainer: (t: Tree, c: Thing) => place(t.root, c),
  insertBefore: (p: El, c: Thing, b: Thing) => place(p, c, b), insertInContainerBefore: (t: Tree, c: Thing, b: Thing) => place(t.root, c, b),
  removeChild: (p: El, c: Thing) => drop(p, c), removeChildFromContainer: (t: Tree, c: Thing) => drop(t.root, c), clearContainer: (t: Tree) => { t.root.kids = []; },
  prepareUpdate: () => true, commitUpdate: (e: El, _p: unknown, _t: unknown, _was: unknown, now: Record<string, any>) => e.set(now), commitTextUpdate: (t: Txt, _was: string, now: string) => { t.text = now; },
  hideInstance: none, hideTextInstance: none, unhideInstance: none, unhideTextInstance: none,
  getCurrentEventPriority: () => DefaultEventPriority, getInstanceFromNode: () => null, beforeActiveInstanceBlur: none, afterActiveInstanceBlur: none,
  prepareScopeUpdate: none, getInstanceFromScope: () => null, detachDeletedInstance: none,
};
// Its types want every name React Native's own renderer has.
const reconciler = createReconciler(how as unknown as Parameters<typeof createReconciler>[0]);

/** A page of its own for React to draw into. */
export function mount(tree: Omit<Tree, "root">): { tree: Tree; draw: (page: ReactNode) => void } {
  const t = tree as Tree;
  t.root = new El(++ids, "root", {}, t);
  const root = reconciler.createContainer(t, 0, null, false, null, "", (e: Error) => console.error("[tv screens]", e), null);
  return { tree: t, draw: (page) => reconciler.updateContainer(page, root, null, none) };
}
/** Runs a tap or a key, and draws what it changed at once. */
export const act = (f: () => void) => reconciler.batchedUpdates(f, undefined);
