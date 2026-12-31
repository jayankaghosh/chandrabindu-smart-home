// For the TV apps: the sliding block gets its whole way at once instead of a new place sixty times a second.
import { useMemo, type CSSProperties } from "react";
import type { Track } from "@/lib/tvScreens/motion";
import { Box, H, REACH, type Block, type Cut, type Now } from "./Blocks";
export * from "./Blocks";

const LOOSE: CSSProperties = { position: "absolute", overflow: "visible" };
export function Scene({ now, cut, moving, skew, cx = 330 }: { now: Now | null; cut: Cut | null; moving: boolean; skew: number; cx?: number }) {
  const s = now?.slide;
  const way = useMemo<Track | null>(() => {
    if (!s) return null;
    const p = (off: number): Track["f"][number] => [(s.axis ? -off : off) * 0.87, off * 0.5, 1, 1, 0, 1], a = -s.from * REACH;
    return { t0: s.t0 + skew, t: [0, s.ms, 2 * s.ms], f: [p(a), p(-a), p(a)], loop: 1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.t0, s?.ms, s?.axis, skew]);
  const floors = now?.floors ?? 0, blocks = now?.blocks ?? [[0, 230, 0, 230] as Block], first = floors - blocks.length + 1, side = cut ? (cut.axis ? -1 : 1) * cut.side : 0;
  return (
    <div className="tw-view" style={{ transform: `translate(${cx}px, ${Math.max(465, 255 + (floors + 1) * H)}px)` }}>
      <svg width="1" height="1" style={LOOSE}>{blocks.map((b, i) => <Box key={first + i} b={b} y={(first + i) * H} n={first + i} />)}</svg>
      {cut && !cut.exact && <svg key={cut.n + String(cut.block)} width="1" height="1" className="tw-fall" style={{ ...LOOSE, "--fx": `${side * 90}px`, "--fr": `${side * 24}deg` } as CSSProperties}><Box b={cut.block} y={cut.n * H} n={cut.n} /></svg>}
      {moving && now && way && <svg width="1" height="1" data-track={way} style={LOOSE}><Box b={now.top} y={(floors + 1) * H} n={floors + 1} /></svg>}
    </div>
  );
}
