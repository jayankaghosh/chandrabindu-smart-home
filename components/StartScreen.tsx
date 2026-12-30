"use client";

import type { LucideIcon } from "lucide-react";
import { Dices, HardDrive, House } from "lucide-react";
import { go } from "./pages";
import { usePageTitle } from "./pageTitle";

/** The first screen: Home Control, Drive or Game Nights, like the TV apps' (experiences/vega-app/src/shell/Launcher.tsx). */
export default function StartScreen({ houseName, driveOn }: { houseName: string; driveOn: boolean }) {
  usePageTitle("");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col items-center justify-center gap-8 px-5 py-10">
      <div className="flex max-w-full items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-md" />
        <h1 className="truncate text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{houseName}</h1>
      </div>
      <div className="grid w-full gap-5 sm:grid-cols-3">
        <Choice icon={House} title="Home Control" note="Rooms, favourites, routines and the rest of the house" onClick={() => go("/home")} />
        <Choice icon={HardDrive} title="Drive" note={driveOn ? "Films, series and your files" : "The drive isn't set up on this hub"} disabled={!driveOn} onClick={() => go("/theatre")} />
        {/* Its own page, not a part of this app: nothing of the house is loaded while a game is on. */}
        <Choice icon={Dices} title="Game Nights" note="Play together on this screen, with phones in hand" onClick={() => location.assign("/games")} />
      </div>
    </main>
  );
}

function Choice({ icon: Icon, title, note, disabled, onClick }: { icon: LucideIcon; title: string; note: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-[11rem] flex-col items-start rounded-3xl border border-white/50 bg-white/50 p-7 text-left shadow-lg backdrop-blur-2xl transition hover:bg-white/70 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-400 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] sm:min-h-[15rem]"
    >
      <Icon size={44} className="text-brand-500 dark:text-white" aria-hidden />
      <span className="mt-auto pt-6 text-2xl font-semibold text-slate-900 dark:text-slate-100">{title}</span>
      <span className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{note}</span>
    </button>
  );
}
