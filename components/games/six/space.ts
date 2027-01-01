// Where a camera just behind the stumps sees things. Metres to a place on the 1280x720 page.
import { PIECES, type P3, type Piece } from "./Batter";

const FAR = 3.7, HIGH = 1.6, ZOOM = 1050, SKY = 250;
/** x, y and how many pixels a metre is there. */
export function at([x, y, z]: P3): [number, number, number] {
  const s = ZOOM / Math.max(0.4, FAR - z);
  return [640 + x * s, SKY + (HIGH - y) * s, s];
}
/** From the page's corner, how much wider and taller, and turned round its middle. */
export type Place = [x: number, y: number, sx: number, sy: number, turn: number];
/** How many pixels a metre of the batter is in the pictures. */
export const NEAR = 226;
/** Each piece's picture: how wide, from joint to joint, and how far it goes on past each. */
export const SIZES: Record<Piece, [w: number, long: number, cap: number]> = {
  thighL: [50, 98, 22], thighR: [54, 98, 22], shinL: [54, 98, 18], shinR: [58, 98, 18], shoeL: [26, 50, 10], shoeR: [26, 50, 10], hips: [72, 34, 18], body: [94, 100, 18], neck: [26, 53, 2], head: [66, 46, 14],
  armL: [36, 70, 16], armR: [40, 70, 16], foreL: [28, 66, 12], foreR: [30, 66, 12], gloveL: [40, 20, 12], gloveR: [42, 20, 12], bat: [30, 196, 3],
};
/** A picture laid from one joint to the other. */
export function laid(n: Piece, [a, b]: [P3, P3]): Place {
  const [w, long, cap] = SIZES[n], [ax, ay, as] = at(a), [bx, by, bs] = at(b), h = long + 2 * cap, k = (as + bs) / 2 / NEAR, l = Math.hypot(bx - ax, by - ay);
  return [(ax + bx) / 2 - w / 2, (ay + by) / 2 - h / 2, k, (l + 2 * cap * k) / h, (Math.atan2(ax - bx, by - ay) * 180) / Math.PI];
}
export { PIECES };
