// For the TV apps: the same way, each new stretch of it given at once as places and times (lib/tvScreens/motion.ts).
/* eslint-disable @next/next/no-img-element */
import { useMemo } from "react";
import type { Run } from "@/lib/games/sing";
import type { Way } from "@/lib/tvScreens/nodes";
import { thin, type Pose, type Track } from "@/lib/tvScreens/motion";
import { screen } from "@/lib/tvScreens/screen";
import { BALL_BOX, high, LAG, seen, Shade, things, type Thing } from "./Ground";

type Props = { run: Pick<Run, "trail">; course: number[]; moving: boolean; skew: number };
const at = (o: Thing, x: number): Pose => { const s = seen(o, x); return [s.x, s.y, s.k, s.k, 0, s.o]; };

/** Everything follows two leads, how far the ball is (in thousandths) and how high: with every note only those are sent. */
function Led({ run, course, skew }: Props) {
  const l = run.trail, from = l[0][0], t0 = from + LAG + skew, t = l.map((p) => Math.round(p[0] - from)), way = course.join();
  const all = useMemo(() => {
    const { behind, before } = things(way.split(",").map(Number));
    const led = (o: Thing) => {
      const xs: number[] = [], f: Pose[] = [];
      for (let x = Math.round((o.x - 6) * 1000); x <= (o.x + 1.5) * 1000; x += 25) { const p = at(o, x / 1000); if (p[5] > 0 || at(o, x / 1000 + 0.025)[5] > 0 || f.at(-1)?.[5]) { xs.push(x); f.push(p); } }
      const k = thin(xs, f);
      return { o, way: { by: "~sing-x", at: k.t, f: k.f } as Way };
    };
    return { behind: behind.map(led), before: before.map(led) };
  }, [way]);
  const xs = l.map((p) => Math.round(p[1] * 1000)), least = Math.min(...xs), most = Math.max(...xs);
  // There a little before it can be seen, so that the TV has it by then.
  const put = ({ o, way: w }: { o: Thing; way: Way }) => most + 600 >= w.at[0] && least <= w.at.at(-1)! && <img key={o.key} data-way={w} src={o.src} alt="" style={o.style} />;
  return (
    <div aria-hidden data-lead={{ "sing-x": { t0, t, v: xs }, "sing-y": { t0, t, v: l.map((p) => +high(p[2]).toFixed(1)) } }}>
      {all.behind.map(put)}
      <Shade />
      <img data-way={BALL} src="/games/sing/ball.webp" alt="" style={BALL_BOX} />
      {all.before.map(put)}
    </div>
  );
}
const BALL: Way = { by: "~sing-y", at: [0, 720], f: [[0, 0, 1, 1, 0, 1], [0, 720, 1, 1, 0, 1]] };

function Told({ run, course, skew }: Props) {
  const l = run.trail, from = l[0][0], t0 = from + LAG + skew, t = l.map((p) => p[0] - from), { behind, before } = things(course);
  const track = (f: Pose[]): Track => ({ t0, ...thin(t, f) });
  // Only what can be seen on this stretch is sent.
  const put = (o: Thing) => {
    const f = l.map(([, x]) => at(o, x));
    return f.some((p) => p[5] > 0) && <img key={o.key} data-track={track(f)} src={o.src} alt="" style={o.style} />;
  };
  return (
    <div aria-hidden>
      {behind.map(put)}
      <Shade />
      <img data-track={track(l.map(([, , y]): Pose => [0, high(y), 1, 1, 0, 1]))} src="/games/sing/ball.webp" alt="" style={BALL_BOX} />
      {before.map(put)}
    </div>
  );
}
export const Ground = (p: Props) => (screen.leads ? <Led {...p} /> : <Told {...p} />);
