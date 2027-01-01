"use client";

import { useEffect, useRef } from "react";
import type { Ball, Hit } from "@/lib/games/six";
import { NAMES, pic, where } from "./flight";

/** `ball` and `hit` say everything: where each thing is follows from the hub's clock, which `skew` turns this screen's into. */
export function Ground({ ball, hit, moving, skew }: { ball: Ball | null; hit: Hit | null; moving: boolean; skew: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const all = [...box.current!.children] as HTMLElement[];
    let id = 0;
    const draw = () => {
      const now = where(ball, hit, Date.now() - skew);
      NAMES.forEach((n, i) => {
        const p = now[n], e = all[i].style, v = p ? "visible" : "hidden", to = p && `translate3d(${p[0].toFixed(2)}px, ${p[1].toFixed(2)}px, 0) rotate(${p[4].toFixed(2)}deg) scale(${p[2].toFixed(4)}, ${p[3].toFixed(4)})`;
        if (e.visibility !== v) e.visibility = v;
        if (to && e.transform !== to) e.transform = to;
      });
      if (moving) id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [ball, hit, moving, skew]);
  return <div ref={box} aria-hidden>{NAMES.map((n) => { const { src, w, h } = pic(n); return <span key={n} className={`sx-it${src ? "" : " sx-dark"}`} style={{ width: w, height: h, backgroundImage: src ? `url("${src}")` : undefined }} />; })}</div>;
}
