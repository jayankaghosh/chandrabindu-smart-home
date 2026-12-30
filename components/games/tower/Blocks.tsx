"use client";

import { memo, useEffect, useRef } from "react";

export type Block = [number, number, number, number];
export interface Slide { t0: number; ms: number; axis: 0 | 1; from: 1 | -1 }
export interface Now { id: string; floors: number; blocks: Block[]; top: Block; slide: Slide }
export interface Cut { block: Block; axis: 0 | 1; side: 1 | -1; n: number; exact: boolean }

const HUES = ["#ff3b5c", "#ff5f2e", "#ff8a1a", "#ffab14", "#ffc51c", "#b4d62c", "#58c93f", "#1fc98a", "#19c0b0", "#2f8bff", "#5a6bff", "#8a4dff", "#ff5fb0"];
export const H = 40, REACH = 300;
const shade = (c: string, f: number) => `rgb(${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * f))).join(" ")})`;
const pt = (x: number, z: number, y: number) => `${((x - z) * 0.87).toFixed(1)},${((x + z) * 0.5 - y).toFixed(1)}`;

/** One block, seen from above a corner. `y` is how high its floor is. */
export const Box = memo(function Box({ b: [x0, x1, z0, z1], y, h = H, n }: { b: Block; y: number; h?: number; n: number }) {
  const c = HUES[((n % 13) + 13) % 13], t = y + h;
  return (
    <>
      <polygon points={`${pt(x0, z0, t)} ${pt(x1, z0, t)} ${pt(x1, z1, t)} ${pt(x0, z1, t)}`} fill={shade(c, 1.02)} />
      <polygon points={`${pt(x0, z1, t)} ${pt(x1, z1, t)} ${pt(x1, z1, y)} ${pt(x0, z1, y)}`} fill={shade(c, 0.82)} />
      <polygon points={`${pt(x1, z0, t)} ${pt(x1, z1, t)} ${pt(x1, z1, y)} ${pt(x1, z0, y)}`} fill={shade(c, 0.62)} />
      <path d={`M${pt(x0, z1, t)}L${pt(x1, z1, t)}L${pt(x1, z0, t)}`} fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={h > 20 ? 1.5 : 0.7} />
    </>
  );
}, (a, b) => String(a.b) === String(b.b) && a.y === b.y && a.n === b.n && a.h === b.h);

/** The tower, the piece that fell off, and the block that slides: by the hub's clock, which `skew` turns this screen's into. */
export function Scene({ now, cut, moving, skew, cx = 330 }: { now: Now | null; cut: Cut | null; moving: boolean; skew: number; cx?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const s = now?.slide;
  useEffect(() => {
    if (!moving || !s) return;
    let id = 0;
    const draw = () => {
      const t = Math.max(0, Date.now() - skew - s.t0) / s.ms, leg = Math.floor(t), part = t - leg;
      const off = s.from * REACH * (leg % 2 ? 1 - 2 * part : 2 * part - 1);
      if (ref.current) ref.current.style.transform = `translate3d(${(s.axis ? -off : off) * 0.87}px, ${off * 0.5}px, 0)`;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
    // The slide's own times say when it is another one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, s?.t0, s?.ms, skew]);

  const floors = now?.floors ?? 0, blocks = now?.blocks ?? [[0, 230, 0, 230] as Block], first = floors - blocks.length + 1;
  const y = Math.max(465, 255 + (floors + 1) * H);
  return (
    <div className="tw-view" style={{ transform: `translate(${cx}px, ${y}px)` }}>
      <svg width="1" height="1" role="img" aria-label={`The tower, ${floors} floors`}>
        {blocks.map((b, i) => <Box key={first + i} b={b} y={(first + i) * H} n={first + i} />)}
        {cut && !cut.exact && (
          <g key={cut.n + String(cut.block)} className="tw-fall" style={{ "--fx": `${(cut.axis ? -1 : 1) * cut.side * 90}px`, "--fr": `${(cut.axis ? -1 : 1) * cut.side * 24}deg`, transformBox: "fill-box", transformOrigin: "center" } as React.CSSProperties}>
            <Box b={cut.block} y={cut.n * H} n={cut.n} />
          </g>
        )}
      </svg>
      {moving && now && <svg ref={ref} className="tw-move" width="1" height="1" aria-hidden><Box b={now.top} y={(floors + 1) * H} n={floors + 1} /></svg>}
    </div>
  );
}
