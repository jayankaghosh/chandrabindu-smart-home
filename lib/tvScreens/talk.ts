// What the hub, the thread that draws and the TV app say to each other. Types only.
import type { Node } from "./scene";
import type { Say } from "./screen";

/** A button on the page. `first`: where the focus starts. `last`: only when an arrow asks for it. `scroll`: the thing it scrolls with. `tell`: the hub wants to know when the focus is on it. */
export interface Spot { id: number; x: number; y: number; w: number; h: number; first?: 1; last?: 1; scroll?: number; tell?: 1 }
/** One message to a TV app: what changed since the last one. `all`: forget what was there. */
export interface FromTv extends Say { all?: 1; set?: Record<string, Node>; del?: string[]; focus?: { page: string; spots: Spot[]; to?: number }; /** The hub's clock when it was sent. */ now?: number }

export type FromWorker = { listen: boolean } | { ask: number; path: string; body: any } | { made: string; body: Uint8Array; type: string } | { scene: FromTv; at: number };
export type ToWorker = { event: string } | { beat: 1 } | { answer: number; ok: boolean; body: unknown } | { again: 1 } | { forgot: string[] } | { press: number } | { focus: number } | { back: 1 };
