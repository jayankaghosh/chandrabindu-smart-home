"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { scrollerOf } from "../More";
import type { PhoneGame, TvGame } from "./types";

/** A box's picture, there only while the box is on screen or within one screen of it: a TV can't hold every game's at once. */
function Art({ src }: { src: string }) {
  const at = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const e = at.current!;
    const eye = new IntersectionObserver((l) => setNear(l[l.length - 1].isIntersecting), { root: scrollerOf(e), rootMargin: "100%" });
    eye.observe(e);
    return () => eye.disconnect();
  }, []);
  return (
    <span ref={at} style={{ position: "absolute", left: "50%", bottom: 5, width: 88, height: 88, marginLeft: -44 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {near && <img src={`/games/${src}.webp`} alt="" width={88} height={88} />}
    </span>
  );
}

/** Something of the game's, standing on the right of its scene. */
const Prop = ({ src, w, h = w, right = 90, top = 70 }: { src: string; w: number; h?: number; right?: number; top?: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/games/${src}.webp`} alt="" width={w} height={h} style={{ position: "absolute", right, top }} />
);

/** What a game's box looks like, and the scene behind the page while it is the one highlighted: the pictures its own pages
    use anyway. Pictures only: a game's own code isn't loaded here. */
export const COVERS: Record<string, { bg: string; ink: string; art: ReactNode; scene: string; pic?: ReactNode }> = {
  liar: { bg: "#ffb81c", ink: "#22150a", art: <Art src="liar/magnifier" />, scene: "radial-gradient(circle at 74% 34%, #7a8bff, #0000 55%), var(--dots), #2a2a9c", pic: <Prop src="liar/magnifier" w={400} /> },
  tambola: { bg: "#d3145a", ink: "#ffe04a", art: <Art src="tambola/elephant" />, scene: "radial-gradient(circle at 74% 34%, #ff7ab4, #0000 55%), var(--rays), #d3145a", pic: <Prop src="tambola/elephant" w={400} /> },
  photo: { bg: "#ffd23f", ink: "#08263a", art: <Art src="photo/camera" />, scene: '#8ccbe8 url("/games/photo/garden.webp") center / cover', pic: <Prop src="photo/camera" w={400} /> },
  bomb: { bg: "#ff7a1f", ink: "#191b16", art: <Art src="bomb/clock" />, scene: "radial-gradient(circle at 74% 34%, #ffd23f, #0000 55%), var(--rays), #ff6a1f", pic: <Prop src="bomb/clock" w={400} /> },
  draw: { bg: "#7a35e8", ink: "#fff", art: <Art src="draw/cover" />, scene: "radial-gradient(circle at 74% 34%, #c59bff, #0000 55%), var(--dots), #6a2bd9", pic: <Prop src="draw/cover" w={400} /> },
  close: { bg: "#57d9b4", ink: "#14181a", art: <Art src="close/cover" />, scene: "radial-gradient(circle at 74% 34%, #c8fff0, #0000 55%), var(--dots), #12b38f", pic: <Prop src="close/front" w={390} top={78} /> },
  ludo: { bg: "#0a86a8", ink: "#fff", art: <Art src="ludo/cover" />, scene: "radial-gradient(circle at 74% 34%, #5fe0ee, #0000 55%), var(--rays), #0a86a8", pic: <Prop src="ludo/front" w={560} h={514} right={30} top={10} /> },
  tower: { bg: "#c2308f", ink: "#fff", art: <Art src="tower/cover" />, scene: '#3a1494 url("/games/tower/sky.webp") 50% 100% / cover', pic: <Prop src="tower/front" w={400} h={443} top={40} /> },
  mind: { bg: "#ff2d95", ink: "#fff", art: <Art src="mind/front" />, scene: '#5a17b8 url("/games/mind/stage.webp") center / cover', pic: <Prop src="mind/front" w={410} top={56} /> },
  uno: { bg: "#a6e22e", ink: "#2b1048", art: <Art src="uno/front" />, scene: "radial-gradient(circle at 74% 34%, #efff9a, #0000 55%), var(--rays), #8fd11c", pic: <Prop src="uno/front" w={410} top={56} /> },
  six: { bg: "#1fa8ff", ink: "#fff", art: <Art src="six/front" />, scene: 'linear-gradient(#0a3a8a40, #0a3a8a40), #4cb648 url("/games/six/stadium.webp") 50% 40% / cover', pic: <Prop src="six/front" w={410} top={56} /> },
  half: { bg: "#ff5b4a", ink: "#fff", art: <Art src="half/front" />, scene: "radial-gradient(circle at 74% 34%, #ffc2a8, #0000 55%), var(--dots), #ee3f33", pic: <Prop src="half/front" w={430} top={50} /> },
  number: { bg: "#2d4bff", ink: "#ffe14a", art: <Art src="number/front" />, scene: "radial-gradient(circle at 74% 34%, #7fb0ff, #0000 55%), var(--rays), #1f38e0", pic: <Prop src="number/front" w={410} top={56} /> },
};

const Wait = () => <div style={{ position: "absolute", inset: 0 }} aria-busy />;

/** Each entry is its own file on the hub, fetched when that game is opened. */
export const TV: Record<string, () => Promise<{ default: TvGame }>> = {
  liar: () => import("./liar/Tv"),
  tambola: () => import("./tambola/Tv"),
  photo: () => import("./photo/Tv"),
  bomb: () => import("./bomb/Tv"),
  draw: () => import("./draw/Tv"),
  close: () => import("./close/Tv"),
  ludo: () => import("./ludo/Tv"),
  tower: () => import("./tower/Tv"),
  mind: () => import("./mind/Tv"),
  uno: () => import("./uno/Tv"),
  six: () => import("./six/Tv"),
  half: () => import("./half/Tv"),
  number: () => import("./number/Tv"),
};
export const PHONE: Record<string, PhoneGame> = {
  liar: dynamic(() => import("./liar/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  tambola: dynamic(() => import("./tambola/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  photo: dynamic(() => import("./photo/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  bomb: dynamic(() => import("./bomb/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  draw: dynamic(() => import("./draw/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  close: dynamic(() => import("./close/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  ludo: dynamic(() => import("./ludo/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  tower: dynamic(() => import("./tower/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  mind: dynamic(() => import("./mind/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  uno: dynamic(() => import("./uno/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  six: dynamic(() => import("./six/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  half: dynamic(() => import("./half/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  number: dynamic(() => import("./number/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
};
