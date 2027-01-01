// The page the hub sent, as the TV has it: every thing by its id, and where the remote is. No drawing here (Stage.tsx).
import type {GroupNode, Node, Pose, Track} from '../../../../lib/tvScreens/nodes';
import type {FromTv, Spot} from '../../../../lib/tvScreens/talk';

export type {FromTv, GroupNode, Node, Pose, Spot, Track};
export type Dir = 'left' | 'right' | 'up' | 'down';

const WAY: Record<Dir, [number, number]> = {left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1]};

/** The nearest button that way, by the same rule as the web page's (components/games/useRemote.ts). */
export function nearest(spots: Spot[], from: Spot, dir: Dir): Spot | null {
  const [wx, wy] = WAY[dir];
  let best: Spot | null = null;
  let least = Infinity;
  for (const b of spots) {
    if (b.id === from.id) continue;
    const dx = b.x + b.w / 2 - from.x - from.w / 2;
    const dy = b.y + b.h / 2 - from.y - from.h / 2;
    const ahead = dx * wx + dy * wy;
    const aside = Math.abs(dx * wy) + Math.abs(dy * wx);
    if (ahead < 4 || (wx && aside > from.h + b.h)) continue;
    const far = ahead + aside * 2;
    if (far < least) {
      least = far;
      best = b;
    }
  }
  return best;
}

export type Stage = ReturnType<typeof createStage>;
export function createStage() {
  const nodes = new Map<string, Node>();
  const watchers = new Map<string, Set<() => void>>();
  const tell = (id: string) => watchers.get(id)?.forEach(f => f());

  let page: string | null = null;
  let spots: Spot[] = [];
  let on: Spot | null = null;
  /** The button the focus was last put on from here. On any other, a person chose it. */
  let put: Spot | null = null;
  let moved = false;
  const offsets = new Map<number, number>();
  /** The hub's clock is this far behind the TV's. The quickest message knows best. */
  let skew = Infinity;

  const focus = (s: Spot | null) => {
    if (s?.id === on?.id) {
      on = s;
      return;
    }
    const old = on;
    on = s;
    if (old) tell(String(old.id));
    if (!s) return;
    if (s.scroll) reveal(s, s.scroll);
    tell(String(s.id));
  };
  /** Moves what scrolls just far enough to see the button whole, with its ring. */
  const reveal = (s: Spot, id: number) => {
    const g = nodes.get(String(id));
    if (g?.k !== 'g' || !g.scroll) return;
    const [, gy] = placeOf(String(id));
    const was = offsets.get(id) ?? 0;
    const top = s.y - gy - 14;
    const end = s.y - gy + s.h + 14;
    const now = Math.max(0, Math.min(g.scroll - g.h, top < was ? top : end > was + g.h ? end - g.h : was));
    if (now === was) return;
    offsets.set(id, now);
    tell(String(id));
  };
  /** Where a group starts on the page. */
  const placeOf = (id: string): [number, number] => {
    for (const [pid, p] of nodes) {
      if (p.k !== 'g' || !p.kids.includes(id) || pid === id) continue;
      const [x, y] = pid === 'top' ? [0, 0] : placeOf(pid);
      const n = nodes.get(id)!;
      return [x + n.x, y + n.y];
    }
    return [0, 0];
  };
  const first = () => {
    put = spots.find(s => s.first) ?? spots.find(s => !s.last) ?? null;
    focus(put);
  };

  return {
    get: (id: string) => nodes.get(id),
    offset: (id: string) => offsets.get(Number(id)) ?? 0,
    focused: () => on,
    /** From the hub's clock to the TV's. */
    skew: () => (skew === Infinity ? 0 : skew),
    watch(id: string, f: () => void): () => void {
      let l = watchers.get(id);
      if (!l) watchers.set(id, (l = new Set()));
      l.add(f);
      return () => {
        l.delete(f);
        if (!l.size && watchers.get(id) === l) watchers.delete(id);
      };
    },
    apply(m: FromTv, now: number): void {
      if (m.now) skew = Math.min(skew, now - m.now);
      const changed = new Set<string>();
      if (m.all) for (const id of [...nodes.keys()]) if (!m.set?.[id]) nodes.delete(id);
      m.del?.forEach(id => nodes.delete(id));
      for (const id in m.set) {
        // Everything comes again after a lost line; what is the same stays as it is, and goes on moving.
        if (m.all && JSON.stringify(nodes.get(id)) === JSON.stringify(m.set[id])) continue;
        nodes.set(id, m.set[id]);
        changed.add(id);
      }
      changed.forEach(tell);
      if (!m.focus) return;
      const f = m.focus;
      spots = f.spots;
      if (page !== f.page) {
        page = f.page;
        moved = false;
        offsets.clear();
        put = null;
        first();
      } else {
        const same = on && spots.find(s => s.id === on!.id);
        const start = spots.find(s => s.first);
        if (!same) first();
        else if (!moved && put && on!.id === put.id && start && start.id !== put.id) first();
        else on = same;
      }
      const to = f.to && spots.find(s => s.id === f.to);
      if (to) focus((put = to));
    },
    /** An arrow. Returns the button it went to, when the hub wants to know. */
    move(dir: Dir): Spot | null {
      const was = on;
      moved = true;
      if (!on) {
        first();
        // Nothing but the button in the corner to go to.
        if (!on && spots[0]) focus(spots[0]);
      } else {
        const to = nearest(spots, on, dir);
        if (to) focus(to);
      }
      return on && on !== was && on.tell ? on : null;
    },
  };
}

/** What a page needs before it can be shown. */
export const pictures = (m: FromTv): string[] => [...new Set(Object.values(m.set ?? {}).flatMap(n => ('src' in n && n.src ? [n.src] : [])))];
