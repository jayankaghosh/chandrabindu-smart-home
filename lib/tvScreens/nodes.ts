// What a page is made of when a TV app draws it. Types only: the Fire TV app reads this file too.
/** x, y, scale x, scale y, degrees, see-through: round the middle of the thing. */
export type Pose = [number, number, number, number, number, number];
/** `f[i]` at `t0 + t[i]` ms (the hub's clock), evenly in between; `loop` starts over. */
export interface Track { t0: number; t: number[]; f: Pose[]; loop?: 1 }

/** Where something has got to along its way, for all that moves with it: `v[i]` at `t0 + t[i]` ms. Its id starts with "~". */
export interface LeadNode extends At { k: "lead"; t0: number; t: number[]; v: number[] }
/** Moves as the lead `by` does: at `f[i]` when that is at `at[i]`, evenly in between. */
export interface Way { by: string; at: number[]; f: Pose[] }

interface At { x: number; y: number; w: number; h: number }
/** A plain box: `c` its colour, `r` how round, `b` an edge [width, colour] inside it. */
export interface BoxNode extends At { k: "box"; c?: string; r?: number; b?: [number, string] }
/** A picture: `src` is a path on the hub. */
export interface ImgNode extends At { k: "img"; src: string; r?: number }
/** One line of letters. x, y: the corner of the font's own box. `a`: c or r when it sits in the middle or at the end of `w`. `e`: room between letters. */
export interface TextNode extends At { k: "text"; s: string; f: string; z: number; c: string; a?: "c" | "r"; e?: number }
/** Pen strokes over `src`, the older ones: [colour, width, x, y, x, y, ...]. */
export interface InkNode extends At { k: "ink"; src?: string; l: (string | number)[][] }
export interface Look { /** The ring: from the button's corner, how round, how thick, its colour. */ ring?: [number, number, number, number, number, number, string]; bg?: string; ink?: string }
/** Things that belong together. `m`: where it is moved to; `t`: how it moves, `way`: after what. `clip`: what hangs over its edge isn't shown.
    `scroll`: how far it reaches when the arrows can scroll it. `go`: it can be pressed. */
export interface GroupNode extends At { k: "g"; kids: string[]; m?: Pose; t?: Track; way?: Way; clip?: 1; r?: number; scroll?: number; go?: Look }
export type Node = BoxNode | ImgNode | TextNode | InkNode | GroupNode | LeadNode;
