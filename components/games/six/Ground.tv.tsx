// For the TV apps: the same ground, with every way worked out before it is gone. Ground.tsx puts each thing in its place
// sixty times a second; here each gets one list of places and times (lib/tvScreens/motion.ts).
import { useMemo } from "react";
import type { Ball, Hit } from "@/lib/games/six";
import { thin, type Pose, type Track } from "@/lib/tvScreens/motion";
import { NAMES, pic, where } from "./flight";

const STEP = 33;

export function Ground({ ball, hit, moving, skew }: { ball: Ball | null; hit: Hit | null; moving: boolean; skew: number }) {
  const tracks = useMemo(() => {
    const t0 = Date.now(), from = t0 - skew, end = !moving || !ball ? from : Math.max(from, ball.t0 + ball.ms + 2_300, hit ? hit.at + 2_600 : 0);
    const times: number[] = [], ways = new Map<string, Pose[]>(NAMES.map((n) => [n, []]));
    for (let t = from; t <= end + STEP; t += STEP) {
      const now = where(ball, hit, t);
      times.push(t - from);
      // The short way round, so a picture never spins back through a whole turn.
      ways.forEach((l, n) => { const p = now[n], old = l.at(-1) ?? [0, 0, 1, 1, 0, 0]; if (p) p[4] += Math.round((old[4] - p[4]) / 360) * 360; l.push(p ? [...p, 1] : [old[0], old[1], old[2], old[3], old[4], 0]); });
    }
    // Not seen until now: it doesn't fly in from where it last was.
    ways.forEach((l) => { for (let i = l.length - 2; i >= 0; i--) if (!l[i][5] && l[i + 1][5]) l[i] = [l[i + 1][0], l[i + 1][1], l[i + 1][2], l[i + 1][3], l[i + 1][4], 0]; });
    return new Map([...ways].filter(([, l]) => l.some((p) => p[5])).map(([n, l]) => [n, { t0, ...thin(times, l) } as Track]));
    // The ball and the hit are new objects in every message; their own times say when they are others.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ball?.t0, hit?.at, moving, skew]);
  return (
    <div aria-hidden>
      {NAMES.map((n) => {
        const { src, w, h } = pic(n), t = tracks.get(n), style = { position: "absolute", left: 0, top: 0, width: w, height: h } as const;
        return !t ? null : src ? <img key={n} alt="" src={src} data-track={t} style={style} /> : <span key={n} className="sx-dark" data-track={t} style={style} />;
      })}
    </div>
  );
}
