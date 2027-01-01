"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { scrollerOf } from "../More";
import type { Sounds } from "./notes";
import type { PhoneGame, TvGame } from "./types";

/** A box's picture, there only while the box is on screen or within one screen of it: a TV can't hold every game's at once. */
export function Art({ id }: { id: string }) {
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
      {near && <img src={`/games/covers/${id}.webp`} alt="" width={88} height={88} />}
    </span>
  );
}

/** Something of the game's, standing on the right of its scene. */
const Prop = ({ src, w, h = w, right = 90, top = 70 }: { src: string; w: number; h?: number; right?: number; top?: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/games/${src}.webp`} alt="" width={w} height={h} style={{ position: "absolute", right, top }} />
);

/** What a game's box looks like (its picture is public/games/covers/<id>.webp, 200 px: a TV is slow to shrink a big one), and the scene behind the page while it is the one highlighted: the pictures its own pages
    use anyway. Pictures only: a game's own code isn't loaded here. */
export const COVERS: Record<string, { bg: string; ink: string; scene: string; pic?: ReactNode }> = {
  liar: { bg: "#ffb81c", ink: "#22150a", scene: "radial-gradient(circle at 74% 34%, #7a8bff, #0000 55%), var(--dots), #2a2a9c", pic: <Prop src="liar/magnifier" w={400} /> },
  tambola: { bg: "#d3145a", ink: "#ffe04a", scene: "radial-gradient(circle at 74% 34%, #ff7ab4, #0000 55%), var(--rays), #d3145a", pic: <Prop src="tambola/elephant" w={400} /> },
  photo: { bg: "#ffd23f", ink: "#08263a", scene: '#8ccbe8 url("/games/photo/garden.webp") center / cover', pic: <Prop src="photo/camera" w={400} /> },
  bomb: { bg: "#ff7a1f", ink: "#191b16", scene: "radial-gradient(circle at 74% 34%, #ffd23f, #0000 55%), var(--rays), #ff6a1f", pic: <Prop src="bomb/clock" w={400} /> },
  draw: { bg: "#7a35e8", ink: "#fff", scene: "radial-gradient(circle at 74% 34%, #c59bff, #0000 55%), var(--dots), #6a2bd9", pic: <Prop src="draw/cover" w={400} /> },
  close: { bg: "#57d9b4", ink: "#14181a", scene: "radial-gradient(circle at 74% 34%, #c8fff0, #0000 55%), var(--dots), #12b38f", pic: <Prop src="close/front" w={390} top={78} /> },
  ludo: { bg: "#0a86a8", ink: "#fff", scene: "radial-gradient(circle at 74% 34%, #5fe0ee, #0000 55%), var(--rays), #0a86a8", pic: <Prop src="ludo/front" w={560} h={514} right={30} top={10} /> },
  tower: { bg: "#c2308f", ink: "#fff", scene: '#3a1494 url("/games/tower/sky.webp") 50% 100% / cover', pic: <Prop src="tower/front" w={400} h={443} top={40} /> },
  mind: { bg: "#ff2d95", ink: "#fff", scene: '#5a17b8 url("/games/mind/stage.webp") center / cover', pic: <Prop src="mind/front" w={410} top={56} /> },
  uno: { bg: "#a6e22e", ink: "#2b1048", scene: "radial-gradient(circle at 74% 34%, #efff9a, #0000 55%), var(--rays), #8fd11c", pic: <Prop src="uno/front" w={410} top={56} /> },
  six: { bg: "#64a91c", ink: "#fff", scene: 'linear-gradient(#10180c40, #10180c40), #64a91c url("/games/six/ground.webp") 50% 50% / cover', pic: <Prop src="six/hitting" w={430} top={46} /> },
  half: { bg: "#ff5b4a", ink: "#fff", scene: "radial-gradient(circle at 74% 34%, #ffc2a8, #0000 55%), var(--dots), #ee3f33", pic: <Prop src="half/front" w={430} top={50} /> },
  number: { bg: "#2d4bff", ink: "#ffe14a", scene: "radial-gradient(circle at 74% 34%, #7fb0ff, #0000 55%), var(--rays), #1f38e0", pic: <Prop src="number/front" w={410} top={56} /> },
  missing: { bg: "#ff6fb5", ink: "#3a0a5c", scene: "radial-gradient(circle at 74% 34%, #ffc4e2, #0000 55%), repeating-linear-gradient(90deg, #ff4fa6 0 70px, #ff6db8 70px 140px)", pic: <Prop src="missing/front" w={420} top={54} /> },
  antakshari: { bg: "#00857a", ink: "#ffd21f", scene: "var(--dots), linear-gradient(100deg, #00857a 58%, #e0007a 58.2%)", pic: <Prop src="antakshari/front" w={420} top={54} /> },
  woods: { bg: "#3a1fc4", ink: "#ffe14a", scene: "radial-gradient(circle at 74% 34%, #ff8a3a, #0000 42%), radial-gradient(120% 60% at 50% 110%, #0a9a7a, #0000 70%), linear-gradient(#2a14a0, #5a2be0)", pic: <Prop src="woods/front" w={440} top={44} /> },
  say: { bg: "#00b3c0", ink: "#fff", scene: "var(--dots), #00a3b4", pic: <Prop src="say/front" w={420} top={54} /> },
  mime: { bg: "#d8142f", ink: "#ffe14a", scene: "repeating-linear-gradient(90deg, #a80a24 0 34px, #d8142f 60px, #f0384a 84px, #d8142f 108px, #a80a24 134px)", pic: <Prop src="mime/front" w={420} top={54} /> },
  lost: { bg: "#f23a8c", ink: "#fff", scene: "var(--rays), #f23a8c", pic: <Prop src="lost/front" w={420} top={54} /> },
  alibi: { bg: "#1a45e0", ink: "#ffd21f", scene: "radial-gradient(circle at 74% 34%, #6f9cff, #0000 55%), var(--dots), #1a45e0", pic: <Prop src="alibi/front" w={420} top={54} /> },
  plead: { bg: "#00a35c", ink: "#fff", scene: "radial-gradient(circle at 74% 34%, #5fe8a8, #0000 55%), var(--rays), #00a35c", pic: <Prop src="plead/front" w={420} top={54} /> },
  who: { bg: "#ffc400", ink: "#3a1070", scene: "radial-gradient(circle at 74% 34%, #ffe980, #0000 55%), var(--rays), #f5a800", pic: <Prop src="who/front" w={420} top={54} /> },
  fib: { bg: "#6a22e8", ink: "#fff", scene: "radial-gradient(circle at 74% 34%, #b795ff, #0000 55%), var(--dots), #6a22e8", pic: <Prop src="fib/front" w={420} top={54} /> },
  dare: { bg: "#b30a8a", ink: "#fff", scene: "radial-gradient(circle at 74% 34%, #ff5fae, #0000 55%), var(--rays), #7a0a86", pic: <Prop src="dare/front" w={420} top={54} /> },
  blank: { bg: "#ffd400", ink: "#1b1030", scene: "radial-gradient(circle at 74% 34%, #ff9a5a, #0000 55%), var(--rays), #f2402c", pic: <Prop src="blank/front" w={420} top={54} /> },
  sing: { bg: "#ff8552", ink: "#23282f", scene: '#cfd8dd url("/games/sing/street.webp") 50% 50% / 2560px auto', pic: <Prop src="sing/front" w={430} top={46} /> },
  advice: { bg: "#0fb5a6", ink: "#fff", scene: "radial-gradient(circle at 74% 34%, #7df0dc, #0000 55%), var(--dots), #0a9a92", pic: <Prop src="advice/front" w={420} top={54} /> },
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
  missing: () => import("./missing/Tv"),
  antakshari: () => import("./antakshari/Tv"),
  woods: () => import("./woods/Tv"),
  say: () => import("./say/Tv"),
  mime: () => import("./mime/Tv"),
  lost: () => import("./lost/Tv"),
  alibi: () => import("./alibi/Tv"),
  plead: () => import("./plead/Tv"),
  who: () => import("./who/Tv"),
  fib: () => import("./fib/Tv"),
  dare: () => import("./dare/Tv"),
  blank: () => import("./blank/Tv"),
  advice: () => import("./advice/Tv"),
  sing: () => import("./sing/Tv"),
};
/** What each game sounds like (notes.ts), fetched with its screens. */
export const SOUNDS: Record<string, () => Promise<{ default: Sounds }>> = {
  liar: () => import("./liar/sounds"),
  tambola: () => import("./tambola/sounds"),
  photo: () => import("./photo/sounds"),
  bomb: () => import("./bomb/sounds"),
  draw: () => import("./draw/sounds"),
  close: () => import("./close/sounds"),
  ludo: () => import("./ludo/sounds"),
  tower: () => import("./tower/sounds"),
  mind: () => import("./mind/sounds"),
  uno: () => import("./uno/sounds"),
  six: () => import("./six/sounds"),
  half: () => import("./half/sounds"),
  number: () => import("./number/sounds"),
  missing: () => import("./missing/sounds"),
  antakshari: () => import("./antakshari/sounds"),
  woods: () => import("./woods/sounds"),
  say: () => import("./say/sounds"),
  mime: () => import("./mime/sounds"),
  lost: () => import("./lost/sounds"),
  alibi: () => import("./alibi/sounds"),
  plead: () => import("./plead/sounds"),
  who: () => import("./who/sounds"),
  fib: () => import("./fib/sounds"),
  dare: () => import("./dare/sounds"),
  blank: () => import("./blank/sounds"),
  advice: () => import("./advice/sounds"),
  sing: () => import("./sing/sounds"),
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
  missing: dynamic(() => import("./missing/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  antakshari: dynamic(() => import("./antakshari/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  woods: dynamic(() => import("./woods/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  say: dynamic(() => import("./say/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  mime: dynamic(() => import("./mime/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  lost: dynamic(() => import("./lost/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  alibi: dynamic(() => import("./alibi/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  plead: dynamic(() => import("./plead/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  who: dynamic(() => import("./who/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  fib: dynamic(() => import("./fib/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  dare: dynamic(() => import("./dare/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  blank: dynamic(() => import("./blank/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  advice: dynamic(() => import("./advice/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
  sing: dynamic(() => import("./sing/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
};
