"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { PhoneGame, TvGame } from "./types";

/** What a game's box looks like. Pictures only: a game's own code isn't loaded for the shelf. */
export const COVERS: Record<string, { bg: string; ink: string; art: ReactNode }> = {
  liar: {
    bg: "#f0b429", ink: "#22150a",
    // eslint-disable-next-line @next/next/no-img-element
    art: <img src="/games/liar/magnifier.webp" alt="" width={128} height={128} style={{ position: "absolute", left: 14, bottom: 6 }} />,
  },
};

const Wait = () => <div style={{ position: "absolute", inset: 0 }} aria-busy />;

/** Each entry is its own file on the hub, fetched when that game is opened. */
export const TV: Record<string, () => Promise<{ default: TvGame }>> = {
  liar: () => import("./liar/Tv"),
};
export const PHONE: Record<string, PhoneGame> = {
  liar: dynamic(() => import("./liar/Phone"), { ssr: false, loading: Wait }) as PhoneGame,
};
