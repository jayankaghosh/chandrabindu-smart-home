"use client";

import { memo, useId } from "react";
import type { Food, Line, Pt } from "@/lib/games/halfShapes";

// Food from above, drawn from the same outline the hub weighs: what you see is exactly what is being cut.
/** rind, flesh, its lighter middle, what is sprinkled on it, and how big those are. */
const SKINS: Record<string, [string, string, string, string[], number]> = {
  melon: ["#1f8a3a", "#f0283c", "#ff6470", ["#2a1210"], 3.4], pizza: ["#c9762a", "#f5a623", "#ffd267", ["#d8301f", "#3b8f35", "#d8301f"], 7.5], banana: ["#d9a40a", "#ffd62e", "#fff08a", ["#b07d10"], 1.8],
  pear: ["#7ea52a", "#b9d84a", "#e6f59a", ["#7d9a2c"], 1.6], leaf: ["#2c7a3a", "#4fb75a", "#93e08c", ["#2f8f42"], 2], fish: ["#d3631f", "#ff9345", "#ffc78f", ["#fff1de"], 3.6], mushroom: ["#8a5230", "#d9a877", "#f7deba", ["#b57a4c"], 3],
  croissant: ["#a85e1c", "#e39a3e", "#ffcf85", ["#b8702a"], 3], star: ["#c98a2a", "#f3c56b", "#ffe9b5", ["#ff5fa2", "#38b6ff", "#7ddb4f"], 3.4], heart: ["#5a2a1a", "#8a4426", "#bd6e44", ["#fff", "#ff9dbf"], 3], gingerbread: ["#7a3d17", "#b8652b", "#e09a55", ["#fff"], 2.4],
  lolly: ["#d1237a", "#ff5fa8", "#ffb3d4", ["#fff", "#ffe14a"], 3], egg: ["#e8e2d4", "#fffdf6", "#fff", ["#f4ecd8"], 2], chilli: ["#a01515", "#e6281f", "#ff7a5c", ["#ff9a80"], 1.8], doughnut: ["#b06a2c", "#ff7fb6", "#ffb7d7", ["#fff", "#38b6ff", "#ffe14a", "#7ddb4f"], 3.4],
  cheese: ["#d8950c", "#ffcb2e", "#ffe98f", ["#f0b21c"], 3], carrot: ["#cc5a0e", "#ff8a24", "#ffba70", ["#e06d12"], 2], pretzel: ["#6e3512", "#a9591f", "#d68f47", ["#fff"], 2.6], dough: ["#cda566", "#f3dba9", "#fff3d6", ["#e2c288"], 2.6],
};
const d = (p: Pt[]) => `M${p.map((q) => q.join(",")).join("L")}Z`;
const outline = (f: Food) => [f.out, ...f.holes].map(d).join("");

export const Bite = memo(function Bite({ food }: { food: Food }) {
  const id = useId().replace(/:/g, ""), [rind, flesh, light, bits, r] = SKINS[food.skin], path = outline(food);
  const xs = food.out.map((p) => p[0]), ys = food.out.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const dots: [number, number, number][] = [];
  for (let i = 0; i < 46; i++) dots.push([x0 + w * ((i * 0.618034 + 0.07) % 1), y0 + h * ((i + 0.5) / 46), i]);
  return (
    <g>
      <defs><clipPath id={`c${id}`}><path d={path} clipRule="evenodd" /></clipPath><radialGradient id={`g${id}`} cx="42%" cy="36%" r="68%"><stop offset="0" stopColor={light} /><stop offset="1" stopColor={flesh} /></radialGradient></defs>
      <path d={path} transform="translate(0 5)" fill="#0000002e" fillRule="evenodd" />
      <g clipPath={`url(#c${id})`}>
        <path d={path} fill={`url(#g${id})`} fillRule="evenodd" />
        {dots.map(([x, y, i]) => <ellipse key={i} cx={x} cy={y} rx={r} ry={r * (food.skin === "pizza" ? 1 : 0.55)} transform={`rotate(${(i * 67) % 180} ${x} ${y})`} fill={bits[i % bits.length]} />)}
        <path d={path} fill="none" stroke={rind} strokeWidth={9} /><path d={path} fill="none" stroke="#ffffff59" strokeWidth={1.6} transform="translate(2.6 4.4)" />
      </g>
    </g>
  );
});

/** The far ends of the cut, well off the board. */
export function ends([x1, y1, x2, y2]: Line, far = 400): Line {
  const n = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / n, uy = (y2 - y1) / n;
  return [x1 - ux * far, y1 - uy * far, x2 + ux * far, y2 + uy * far];
}
/** The food, cut and pulled apart. */
export function Cut({ foods, line, gap = 7, z, className }: { foods: Food[]; line: Line | null; gap?: number; z: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  if (!line) return <svg className={className} width={z} height={z} viewBox="-112 -112 224 224" aria-hidden>{foods.map((f, i) => <Bite key={i} food={f} />)}</svg>;
  const [x1, y1, x2, y2] = ends(line), n = Math.hypot(x2 - x1, y2 - y1), nx = (-(y2 - y1) / n) * 600, ny = ((x2 - x1) / n) * 600;
  return (
    <svg className={className} width={z} height={z} viewBox="-120 -120 240 240" aria-hidden>
      {[1, -1].map((s) => (
        <g key={s} transform={`translate(${((nx * s * gap) / 600).toFixed(1)} ${((ny * s * gap) / 600).toFixed(1)})`}>
          <clipPath id={`h${id}${s}`}><polygon points={`${x1},${y1} ${x2},${y2} ${x2 + nx * s},${y2 + ny * s} ${x1 + nx * s},${y1 + ny * s}`} /></clipPath>
          <g clipPath={`url(#h${id}${s})`}>{foods.map((f, i) => <Bite key={i} food={f} />)}</g>
        </g>
      ))}
    </svg>
  );
}
export const ASK: Record<string, [string, string]> = {
  half: ["Cut it in half", "Two equal pieces, one straight cut."], third: ["Cut off one third", "One piece should be a third of it."], quarter: ["Cut off a quarter", "One piece should be a quarter of it."],
  both: ["Halve them both", "One cut, through the two of them."], memory: ["From memory", "Look well. Then it's gone, and you cut it in half."],
};
const n = (x: number) => String(Math.round(x * 10) / 10);
/** 48.2 / 51.8, or both smaller parts when there were two to halve. */
export const split = (parts: number[]) => (parts.length > 1 ? parts.map((p) => `${n(p)}%`).join(" and ") : `${n(parts[0])} / ${n(100 - parts[0])}`);
export const praise = (off: number) => (off < 0.5 ? "Surgical!" : off < 1.5 ? "A steady hand" : off < 4 ? "Pretty fair" : off < 8 ? "Somebody's annoyed" : off < 15 ? "That's not sharing" : "You kept the big one, didn't you?");
