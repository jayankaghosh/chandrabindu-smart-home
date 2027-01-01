// For the TV apps: the same way, each new stretch of it given at once as places and times (lib/tvScreens/motion.ts).
/* eslint-disable @next/next/no-img-element */
import type { Run } from "@/lib/games/sing";
import { thin, type Pose, type Track } from "@/lib/tvScreens/motion";
import { BALL_BOX, high, LAG, seen, Shade, things, type Thing } from "./Ground";

export function Ground({ run, course, skew }: { run: Pick<Run, "trail">; course: number[]; moving: boolean; skew: number }) {
  const l = run.trail, from = l[0][0], t0 = from + LAG + skew, t = l.map((p) => p[0] - from), { behind, before } = things(course);
  const track = (f: Pose[]): Track => ({ t0, ...thin(t, f) });
  // Only what can be seen on this stretch is sent.
  const put = (o: Thing) => {
    const f = l.map(([, x]): Pose => { const s = seen(o, x); return [s.x, s.y, s.k, s.k, 0, s.o]; });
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
