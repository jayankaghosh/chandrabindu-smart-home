// The batter, as joints in space: where they are at a few moments of each stroke, and everything in between worked out.
// Metres: across (off side to the right), up, towards the camera. The batter's own spot is at CREASE.
export type P3 = [number, number, number];
/** What is known of a moment: middle of the hips, of the shoulders, the head, both feet, the hands, and which way the bat points. */
interface Pose { hip: P3; sho: P3; head: P3; back: P3; front: P3; hands: P3; bat: P3 }
export type Stroke = "straight" | "pull" | "drive" | "cut" | "out";
type Key = [ms: number, pose: Partial<Pose>];

export const CREASE: P3 = [-0.74, 0, -0.95];
const STANCE: Pose = { hip: [-0.12, 0.84, 0.02], sho: [0.1, 1.27, -0.03], head: [0.24, 1.5, -0.08], back: [-0.17, 0.07, 0.26], front: [0.1, 0.07, -0.26], hands: [0.34, 0.76, 0.02], bat: [0.16, -1, 0.06] };
const LIFT: Partial<Pose> = { sho: [0.07, 1.29, 0.02], hands: [0.2, 1.06, 0.2], bat: [-0.1, 0.86, 0.5] };
/** From the tap: the bat is already up by then, and meets the ball at MEETS. */
export const MEETS = 170, DONE = 1_000;
const STROKES: Record<Stroke, Key[]> = {
  straight: [
    [0, LIFT], [90, { front: [0.16, 0.07, -0.55], hip: [-0.04, 0.84, -0.14], sho: [0.13, 1.28, -0.2], head: [0.24, 1.5, -0.28], hands: [0.34, 1.0, -0.12], bat: [0.02, 0.05, 1] }],
    [MEETS, { front: [0.2, 0.07, -0.72], hip: [0, 0.84, -0.22], sho: [0.16, 1.27, -0.3], head: [0.27, 1.49, -0.4], hands: [0.5, 0.93, -0.42], bat: [0.28, -0.95, -0.1] }],
    [250, { front: [0.2, 0.07, -0.72], hip: [0.02, 0.86, -0.24], sho: [0.16, 1.31, -0.3], head: [0.24, 1.55, -0.36], hands: [0.48, 1.25, -0.72], bat: [0.12, 0.1, -1] }],
    [360, { front: [0.2, 0.07, -0.72], hip: [0.02, 0.9, -0.24], sho: [0.1, 1.38, -0.28], head: [0.16, 1.63, -0.34], hands: [0.14, 1.72, -0.56], bat: [-0.3, 0.9, -0.1] }],
    [520, { front: [0.2, 0.07, -0.72], hip: [0.02, 0.9, -0.24], sho: [0.08, 1.38, -0.26], head: [0.13, 1.63, -0.32], hands: [0, 1.74, -0.42], bat: [-0.55, 0.1, 0.8] }],
  ],
  pull: [
    [0, LIFT], [90, { back: [-0.22, 0.07, 0.3], front: [0.12, 0.07, -0.2], hip: [-0.1, 0.9, 0.05], sho: [0.02, 1.36, 0.02], head: [0.12, 1.6, -0.06], hands: [0.34, 1.2, 0], bat: [0.75, 0.3, 0.6] }],
    [MEETS, { back: [-0.2, 0.07, 0.3], front: [-0.02, 0.07, -0.3], hip: [-0.1, 0.9, 0.02], sho: [-0.02, 1.36, -0.05], head: [0.06, 1.6, -0.14], hands: [0.28, 1.12, -0.42], bat: [0.62, -0.1, -0.78] }],
    [250, { back: [-0.16, 0.1, 0.26], front: [-0.14, 0.07, -0.3], hip: [-0.1, 0.91, 0], sho: [-0.1, 1.38, -0.08], head: [-0.05, 1.62, -0.16], hands: [-0.22, 1.2, -0.52], bat: [-0.75, 0.15, -0.6] }],
    [370, { back: [-0.12, 0.14, 0.22], front: [-0.24, 0.07, -0.28], hip: [-0.14, 0.92, 0], sho: [-0.16, 1.39, -0.06], head: [-0.14, 1.63, -0.14], hands: [-0.48, 1.42, -0.2], bat: [-0.8, 0.6, 0.3] }],
    [540, { back: [-0.12, 0.14, 0.22], front: [-0.24, 0.07, -0.28], hip: [-0.14, 0.92, 0], sho: [-0.16, 1.39, -0.04], head: [-0.16, 1.63, -0.12], hands: [-0.46, 1.52, 0], bat: [-0.3, 0.4, 0.9] }],
  ],
  drive: [
    [0, LIFT], [90, { front: [0.42, 0.07, -0.5], hip: [0.08, 0.8, -0.1], sho: [0.26, 1.22, -0.16], head: [0.4, 1.43, -0.24], hands: [0.5, 0.98, -0.06], bat: [0.02, 0.1, 1] }],
    [MEETS, { front: [0.6, 0.07, -0.62], hip: [0.18, 0.76, -0.16], sho: [0.4, 1.16, -0.24], head: [0.57, 1.37, -0.34], hands: [0.84, 0.86, -0.4], bat: [0.3, -0.95, -0.1] }],
    [250, { front: [0.6, 0.07, -0.62], hip: [0.2, 0.77, -0.18], sho: [0.42, 1.2, -0.26], head: [0.58, 1.42, -0.34], hands: [0.95, 1.16, -0.62], bat: [0.55, 0.1, -0.85] }],
    [360, { front: [0.6, 0.07, -0.62], hip: [0.2, 0.79, -0.18], sho: [0.4, 1.25, -0.24], head: [0.53, 1.48, -0.32], hands: [0.72, 1.56, -0.6], bat: [0.15, 1, -0.2] }],
    [520, { front: [0.6, 0.07, -0.62], hip: [0.2, 0.79, -0.18], sho: [0.38, 1.26, -0.24], head: [0.51, 1.49, -0.32], hands: [0.6, 1.64, -0.5], bat: [-0.25, 0.85, 0.45] }],
  ],
  cut: [
    [0, LIFT], [90, { back: [0.22, 0.07, 0.24], hip: [0.02, 0.85, 0.06], sho: [0.18, 1.29, 0.02], head: [0.34, 1.51, -0.04], hands: [0.44, 1.22, 0.12], bat: [0.25, 0.75, 0.6] }],
    [MEETS, { back: [0.3, 0.07, 0.24], hip: [0.08, 0.82, 0.06], sho: [0.26, 1.24, 0], head: [0.44, 1.45, -0.06], hands: [0.74, 0.98, -0.02], bat: [0.95, -0.3, -0.15] }],
    [250, { back: [0.3, 0.07, 0.24], hip: [0.08, 0.83, 0.06], sho: [0.26, 1.26, 0], head: [0.42, 1.48, -0.06], hands: [0.72, 1.02, -0.3], bat: [0.45, -0.1, -0.9] }],
    [360, { back: [0.3, 0.07, 0.24], hip: [0.08, 0.85, 0.06], sho: [0.22, 1.3, -0.02], head: [0.37, 1.53, -0.08], hands: [0.42, 1.34, -0.44], bat: [-0.5, 0.45, -0.6] }],
    [520, { back: [0.3, 0.07, 0.24], hip: [0.08, 0.85, 0.06], sho: [0.2, 1.31, -0.02], head: [0.34, 1.54, -0.08], hands: [0.22, 1.5, -0.36], bat: [-0.8, 0.5, 0.15] }],
  ],
  out: [
    [0, {}], [380, { hip: [-0.12, 0.92, 0.04], sho: [-0.06, 1.41, 0.04], head: [-0.02, 1.65, 0.05], hands: [0.2, 0.9, 0.1], bat: [0.1, -1, 0.15] }],
    [800, { hip: [-0.12, 0.92, 0.04], sho: [-0.04, 1.38, 0.05], head: [0.06, 1.57, 0.1], hands: [0.18, 0.84, 0.12], bat: [0.05, -1, 0.15] }],
  ],
};
const PARTS = Object.keys(STANCE) as (keyof Pose)[];
const len = (a: P3) => Math.hypot(...a), sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: P3): P3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const soft = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const blend = (a: Pose, b: Pose, t: number): Pose => Object.fromEntries(PARTS.map((p) => [p, a[p].map((v, i) => v + (b[p][i] - v) * t)])) as unknown as Pose;
const full = (p: Partial<Pose>): Pose => ({ ...STANCE, ...p });

/** One smooth line through all the moments, not a stop at each. */
function along(keys: Key[], ms: number): Pose {
  const last = keys.length - 1;
  if (ms <= keys[0][0]) return full(keys[0][1]);
  if (ms >= keys[last][0]) return full(keys[last][1]);
  const i = keys.findIndex(([t]) => t > ms) - 1, k = (j: number) => keys[Math.max(0, Math.min(last, j))], [t1, a] = k(i), [t2, b] = k(i + 1), [t0, z] = k(i - 1), [t3, c] = k(i + 2), h = t2 - t1, u = (ms - t1) / h;
  const A = full(a), B = full(b), Z = full(z), C = full(c);
  return Object.fromEntries(PARTS.map((p) => [p, A[p].map((v, n) => {
    const m1 = i === 0 ? 0 : ((B[p][n] - Z[p][n]) / (t2 - t0)) * h, m2 = i + 1 === last ? 0 : ((C[p][n] - v) / (t3 - t1)) * h;
    return (2 * u ** 3 - 3 * u * u + 1) * v + (u ** 3 - 2 * u * u + u) * m1 + (3 * u * u - 2 * u ** 3) * B[p][n] + (u ** 3 - u * u) * m2;
  })])) as unknown as Pose;
}
/** How long a stroke is held at its end, and how long the way back to the stance takes. */
const HOLD = 200, BACK = 480;
/** The batter `ms` after the bat started to move; `up` is how far the bat is lifted while the ball is on its way. */
function posed(stroke: Stroke | null, ms: number, up: number, breath: number): Pose {
  const wait = blend(STANCE, full(LIFT), soft(up));
  wait.sho[1] += breath * 0.008; wait.head[1] += breath * 0.01; wait.hands[1] += breath * 0.014;
  if (!stroke || ms < 0) return wait;
  const keys = STROKES[stroke], end = keys.at(-1)![0] + (stroke === "out" ? 900 : HOLD), p = along(keys, ms);
  return ms <= end ? p : blend(p, wait, soft((ms - end) / BACK));
}

/** The middle joint of a leg or an arm: both bones keep their length, and it bends towards `way`. */
function bend(a: P3, b: P3, one: number, two: number, way: P3): P3 {
  const d = sub(b, a), l = Math.min(len(d), (one + two) * 0.999), u = unit(d), x = (one * one - two * two + l * l) / (2 * l), h = Math.sqrt(Math.max(0, one * one - x * x));
  const k = way[0] * u[0] + way[1] * u[1] + way[2] * u[2];
  return add(add(a, u, x), unit(add(way, u, -k)), h);
}
/** Each piece of the picture, the furthest away first, from joint to joint. */
export type Piece = "shinL" | "thighL" | "shoeL" | "armL" | "foreL" | "shinR" | "thighR" | "shoeR" | "hips" | "body" | "neck" | "head" | "armR" | "bat" | "foreR" | "gloveL" | "gloveR";
export const PIECES: Piece[] = ["shoeL", "thighL", "shinL", "armL", "foreL", "shoeR", "thighR", "shinR", "hips", "body", "neck", "head", "bat", "gloveL", "armR", "foreR", "gloveR"];
export function joints(stroke: Stroke | null, ms: number, up: number, breath: number): Record<Piece, [P3, P3]> {
  const p = posed(stroke, ms, up, breath), dir = unit(p.bat), at = (v: P3) => add(v, CREASE);
  // The shoulders turn towards the hands.
  const turn = Math.max(-1, Math.min(1, (p.hands[0] - p.sho[0]) * 1.1)), side: P3 = unit([0.45 - turn * 0.35, -0.04, 1]), sL = add(p.sho, side, -0.18), sR = add(p.sho, side, 0.18), hL = add(p.hip, [0.05, 0, -0.1]), hR = add(p.hip, [-0.05, 0, 0.1]);
  const top = add(p.hands, dir, -0.06), low = add(p.hands, dir, 0.07), kL = bend(hL, p.front, 0.43, 0.43, [1, 0.1, -0.35]), kR = bend(hR, p.back, 0.43, 0.43, [1, 0.1, 0.1]), eL = bend(sL, top, 0.31, 0.29, [0.5, -0.5, -0.7]), eR = bend(sR, low, 0.31, 0.29, [0, -1, 0.5]);
  const toe = (f: P3): P3 => add(f, [0.17, -0.02, -0.08]);
  p.head = add(p.sho, sub(p.head, p.sho), 0.84);
  const line: Record<Piece, [P3, P3]> = {
    shoeL: [add(p.front, [-0.05, 0, 0]), toe(p.front)], thighL: [hL, kL], shinL: [kL, p.front], armL: [sL, eL], foreL: [eL, top], shoeR: [add(p.back, [-0.05, 0, 0]), toe(p.back)], thighR: [hR, kR], shinR: [kR, p.back],
    hips: [add(p.hip, [0.01, 0.09, 0]), add(p.hip, [0, -0.06, 0])], body: [p.sho, p.hip], neck: [p.head, p.sho], head: [add(p.head, unit(sub(p.head, p.sho)), 0.11), add(p.head, unit(sub(p.head, p.sho)), -0.09)], bat: [add(p.hands, dir, -0.14), add(p.hands, dir, 0.72)], gloveL: [add(top, dir, -0.045), add(top, dir, 0.045)], armR: [sR, eR], foreR: [eR, low], gloveR: [add(low, dir, -0.045), add(low, dir, 0.045)],
  };
  for (const k of PIECES) line[k] = [at(line[k][0]), at(line[k][1])];
  return line;
}
/** Where the bat meets the ball. */
export const spot = (stroke: Stroke): P3 => { const [a, b] = joints(stroke, MEETS, 1, 0).bat; return add(a, sub(b, a), 0.74); };
