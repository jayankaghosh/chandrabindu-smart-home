// What many things move after (LeadNode in lib/tvScreens/nodes.ts): one number each, which the TV itself moves on. A new
// stretch of the way is then one small thing to start, however much follows it.
import {Animated} from 'react-native';
import type {Stage} from './stage';
import type {LeadNode} from '../../../../lib/tvScreens/nodes';

/** A turn smaller than this can't be seen. */
const LEAST = 6;
/** A stretch that came too late is still gone over, quickly, and not jumped. */
const QUICK_MS = 60;

/** Where the way is at `x` ms. */
export function along(n: Pick<LeadNode, 't' | 'v'>, x: number): number {
  const i = n.t.findIndex(t => t >= x);
  if (i < 0) return n.v[n.v.length - 1];
  if (!i) return n.v[0];
  return n.v[i - 1] + ((n.v[i] - n.v[i - 1]) * (x - n.t[i - 1])) / (n.t[i] - n.t[i - 1] || 1);
}
/** When it turns round after `x`, and its end. In between it only goes one way. */
export function turns(n: Pick<LeadNode, 't' | 'v'>, x: number): number[] {
  const out: number[] = [];
  const start = along(n, x);
  let dir = 0;
  let best = {t: x, v: start};
  n.t.forEach((t, i) => {
    if (t <= x) return;
    const v = n.v[i];
    if (!dir) {
      if (Math.abs(v - start) < LEAST) return;
      dir = Math.sign(v - start);
      best = {t, v};
    } else if ((v - best.v) * dir >= 0) best = {t, v};
    else if ((best.v - v) * dir >= LEAST) {
      out.push(best.t);
      dir = -dir;
      best = {t, v};
    }
  });
  out.push(Math.max(x, n.t[n.t.length - 1]));
  return out;
}

export type Leads = ReturnType<typeof createLeads>;
export function createLeads(stage: Stage) {
  const all = new Map<string, {value: Animated.Value; stop: () => void}>();

  const open = (id: string) => {
    const value = new Animated.Value(0);
    let was: LeadNode | null = null;
    let lot = 0;
    const drive = () => {
      const n = stage.get(id);
      if (n?.k !== 'lead' || n === was) return;
      const mine = ++lot;
      const now = () => Date.now() - stage.skew() - n.t0;
      // From wherever the TV has it now. Only another way altogether starts where it says.
      if (!was || was.t0 + was.t[was.t.length - 1] < n.t0 || was.t0 > n.t0) value.setValue(along(n, now()));
      was = n;
      const ends = turns(n, now());
      const go = (i: number) => {
        if (i >= ends.length || mine !== lot) return;
        const a = Math.min(now(), ends[i]);
        const from = along(n, a);
        const to = along(n, ends[i]);
        const even = Math.abs(to - from) < LEAST;
        Animated.timing(value, {
          toValue: to,
          duration: Math.max(QUICK_MS, ends[i] - a),
          easing: k => (even || k >= 1 ? k : Math.max(0, Math.min(1, (along(n, a + k * (ends[i] - a)) - from) / (to - from)))),
          useNativeDriver: true,
        }).start(({finished}) => finished && go(i + 1));
      };
      go(0);
    };
    const unwatch = stage.watch(id, drive);
    drive();
    return {
      value,
      stop: () => {
        lot++;
        unwatch();
        value.stopAnimation();
      },
    };
  };

  return {
    get(id: string): Animated.Value {
      let l = all.get(id);
      if (!l) all.set(id, (l = open(id)));
      return l.value;
    },
    close() {
      all.forEach(l => l.stop());
      all.clear();
    },
  };
}
