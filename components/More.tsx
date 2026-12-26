"use client";

import { useEffect, useRef, useState } from "react";

/** How many of a long list to draw: `step` at first, and as many again each time its end is nearly on screen. Also: back to the start. */
export function useSome(step: number): [number, () => void, () => void] {
  const [n, setN] = useState(step);
  return [n, () => setN((was) => was + step), () => setN(step)];
}

/** The box that scrolls `e`, or null for the page itself. */
export function scrollerOf(e: Element): Element | null {
  for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflow)) return p;
  return null;
}

/** Goes after the last one drawn, while there are more. `drawn` is how many there are now. */
export function More({ drawn, onMore }: { drawn: number; onMore: () => void }) {
  const at = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  more.current = onMore;
  useEffect(() => {
    const e = at.current!;
    // Watched afresh after each step: if the end is still near, the next one follows.
    // The last report counts: a quick scroll sends "not yet" and "now" together.
    const eye = new IntersectionObserver((l) => { if (l[l.length - 1].isIntersecting) more.current(); }, { root: scrollerOf(e), rootMargin: "100%" });
    eye.observe(e);
    return () => eye.disconnect();
  }, [drawn]);
  return <div ref={at} aria-hidden style={{ width: 1, height: 1 }} />;
}
