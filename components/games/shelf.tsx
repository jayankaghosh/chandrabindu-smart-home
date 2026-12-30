"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { PhoneGame, TvGame } from "./types";

// eslint-disable-next-line @next/next/no-img-element
const Art = ({ src }: { src: string }) => <img src={`/games/${src}.webp`} alt="" width={128} height={128} style={{ position: "absolute", left: 14, bottom: 6 }} />;

/** Something of the game's, standing on the right of its scene. */
const Prop = ({ src, w, h = w, right = 90, top = 70 }: { src: string; w: number; h?: number; right?: number; top?: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/games/${src}.webp`} alt="" width={w} height={h} style={{ position: "absolute", right, top }} />
);

/** What a game's box looks like, and the scene behind the page while it is the one highlighted: the pictures its own pages
    use anyway. Pictures only: a game's own code isn't loaded here. */
export const COVERS: Record<string, { bg: string; ink: string; art: ReactNode; scene: string; pic?: ReactNode }> = {
  liar: { bg: "#f0b429", ink: "#22150a", art: <Art src="liar/magnifier" />, scene: '#5a3a22 url("/games/liar/table.webp")', pic: <Prop src="liar/magnifier" w={400} /> },
  tambola: { bg: "#8d1246", ink: "#ffd54a", art: <Art src="tambola/elephant" />, scene: 'radial-gradient(circle at 75% 35%, #ff5b8a55, #0000 60%), #8d1246 url("/games/tambola/velvet.webp")', pic: <Prop src="tambola/elephant" w={390} /> },
  photo: { bg: "#ffd84d", ink: "#08263a", art: <Art src="photo/camera" />, scene: '#8ccbe8 url("/games/photo/garden.webp") center / cover', pic: <Prop src="photo/camera" w={390} /> },
  bomb: { bg: "#e4581b", ink: "#191b16", art: <Art src="bomb/clock" />, scene: '#e4581b url("/games/bomb/wall.webp")', pic: <Prop src="bomb/clock" w={400} /> },
  draw: { bg: "#f7f1e3", ink: "#7d2e46", art: <Art src="draw/cover" />, scene: '#7d2e46 url("/games/draw/wall.webp")', pic: <Prop src="draw/cover" w={380} right={100} top={76} /> },
  ludo: { bg: "#d32f2f", ink: "#fff", art: <Art src="ludo/cover" />, scene: '#3a2413 url("/games/wood.webp")', pic: <Prop src="ludo/front" w={590} h={573} right={20} top={-10} /> },
  tower: { bg: "#0d2a86", ink: "#fff", art: <Art src="tower/cover" />, scene: '#0d2a86 url("/games/tower/sky.webp") 50% 100% / cover', pic: <Prop src="tower/front" w={400} h={443} top={50} /> },
};

const Wait = () => <div style={{ position: "absolute", inset: 0 }} aria-busy />;

/** Each entry is its own file on the hub, fetched when that game is opened. */
export const TV: Record<string, () => Promise<{ default: TvGame }>> = {
  liar: () => import("./liar/Tv"),
  tambola: () => import("./tambola/Tv"),
  photo: () => import("./photo/Tv"),
  bomb: () => import("./bomb/Tv"),
  draw: () => import("./draw/Tv"),
  ludo: () => import("./ludo/Tv"),
  tower: () => import("./tower/Tv"),
};
export const PHONE: Record<string, PhoneGame> = {
  liar: dynamic(() => import("./liar/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  tambola: dynamic(() => import("./tambola/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  photo: dynamic(() => import("./photo/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  bomb: dynamic(() => import("./bomb/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  draw: dynamic(() => import("./draw/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  ludo: dynamic(() => import("./ludo/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  tower: dynamic(() => import("./tower/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
};
