"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { PhoneGame, TvGame } from "./types";

// eslint-disable-next-line @next/next/no-img-element
const Art = ({ src }: { src: string }) => <img src={`/games/${src}.webp`} alt="" width={128} height={128} style={{ position: "absolute", left: 14, bottom: 6 }} />;

/** What a game's box looks like. Pictures only: a game's own code isn't loaded for the shelf. */
export const COVERS: Record<string, { bg: string; ink: string; art: ReactNode }> = {
  liar: {
    bg: "#f0b429", ink: "#22150a",
    art: <Art src="liar/magnifier" />,
  },
  tambola: { bg: "#8d1246", ink: "#ffd54a", art: <Art src="tambola/elephant" /> },
  photo: { bg: "#ffd84d", ink: "#08263a", art: <Art src="photo/camera" /> },
  bomb: { bg: "#e4581b", ink: "#191b16", art: <Art src="bomb/clock" /> },
  draw: { bg: "#f7f1e3", ink: "#7d2e46", art: <Art src="draw/cover" /> },
  close: { bg: "#c4ebe0", ink: "#14181a", art: <Art src="close/cover" /> },
  ludo: { bg: "#d32f2f", ink: "#fff", art: <Art src="ludo/cover" /> },
  tower: { bg: "#0d2a86", ink: "#fff", art: <Art src="tower/cover" /> },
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
};
