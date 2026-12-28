"use client";

import { motion } from "framer-motion";
import { Star, LayoutGrid, Play, Zap, Sparkles, Lightbulb, WifiOff, Mic, Link2, BarChart3, Monitor, Command, Moon, AlarmClock, GraduationCap, HardDrive, Share2, Clapperboard, Tv } from "lucide-react";
import NavTile from "./NavTile";
import { gridContainer } from "./motion";
import { useSchedules } from "../schedules";
import { useDriveEnabled } from "../drive/useDriveEnabled";

export type Section = "favourites" | "rooms" | "tvs" | "goodnight" | "routines" | "automations" | "shortcuts" | "switchGroups" | "schedules" | "usage" | "screensaver" | "insights" | "voice" | "learn" | "drive" | "theatre" | "share";

const SECTIONS: { key: Section; title: string; subtitle: string; icon: any; accent: string; adminOnly?: boolean; driveOnly?: boolean }[] = [
  { key: "favourites", title: "Favourites", subtitle: "Your starred switches", icon: Star, accent: "from-amber-400 to-orange-500" },
  { key: "rooms", title: "Rooms", subtitle: "Browse by room", icon: LayoutGrid, accent: "from-brand-500 to-brand-400" },
  { key: "tvs", title: "TVs", subtitle: "A remote for every TV", icon: Tv, accent: "from-violet-500 to-indigo-600" },
  { key: "goodnight", title: "Goodnight", subtitle: "A calm walk round the house", icon: Moon, accent: "from-indigo-600 to-slate-700" },
  { key: "routines", title: "Routines", subtitle: "Run a scene", icon: Play, accent: "from-fuchsia-500 to-pink-500" },
  { key: "automations", title: "Automations", subtitle: "If this, then that", icon: Zap, accent: "from-emerald-400 to-teal-500" },
  { key: "shortcuts", title: "Shortcuts", subtitle: "Run on demand or by URL", icon: Command, accent: "from-sky-500 to-indigo-500" },
  { key: "switchGroups", title: "Switch Groups", subtitle: "Keep switches in sync", icon: Link2, accent: "from-indigo-500 to-blue-500" },
  { key: "schedules", title: "Schedules", subtitle: "Turn things on or off later", icon: AlarmClock, accent: "from-sky-400 to-blue-500" },
  { key: "usage", title: "Usage", subtitle: "Power, cost and switch time", icon: BarChart3, accent: "from-rose-400 to-red-500" },
  { key: "screensaver", title: "Screensaver", subtitle: "Clock & photos when idle", icon: Monitor, accent: "from-slate-500 to-slate-400" },
  { key: "insights", title: "Insights", subtitle: "Your home at a glance", icon: Sparkles, accent: "from-sky-400 to-cyan-500" },
  { key: "voice", title: "Voice", subtitle: "Talk to your home", icon: Mic, accent: "from-violet-500 to-purple-600" },
  { key: "learn", title: "Teach", subtitle: "Teach the assistant", icon: GraduationCap, accent: "from-amber-400 to-orange-500", adminOnly: true },
  { key: "theatre", title: "Theatre", subtitle: "Films & series", icon: Clapperboard, accent: "from-rose-500 to-indigo-600", driveOnly: true },
  { key: "drive", title: "Drive", subtitle: "Files on the hub", icon: HardDrive, accent: "from-cyan-500 to-blue-600", driveOnly: true },
  { key: "share", title: "Nearby Share", subtitle: "Send files to a device", icon: Share2, accent: "from-teal-500 to-emerald-600" },
];

export default function SleekHome({
  onCount,
  offline,
  onOpen,
  onShowOn,
  onShowOffline,
  isAdmin = false,
}: {
  isAdmin?: boolean;
  onCount: number;
  offline: number;
  onOpen: (s: Section) => void;
  onShowOn: () => void;
  onShowOffline: () => void;
}) {
  const pending = useSchedules().length;
  const driveOn = useDriveEnabled();
  return (
    <div>
      {/* Glanceable status strip */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button
          onClick={onShowOn}
          aria-label={`${onCount} on, show what's on`}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/50 px-3.5 py-1.5 text-sm font-medium text-slate-700 backdrop-blur-xl transition hover:bg-white/70 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.1]"
        >
          <Lightbulb size={15} className={onCount > 0 ? "text-amber-500" : "text-slate-400"} />
          {onCount} on
        </button>
        {offline > 0 && (
          <button
            onClick={onShowOffline}
            aria-label={`${offline} offline, show which`}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3.5 py-1.5 text-sm font-medium text-amber-700 transition hover:bg-amber-500/25 dark:text-amber-300"
          >
            <WifiOff size={15} />
            {offline} offline
          </button>
        )}
      </div>

      <motion.div
        variants={gridContainer}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
      >
        {SECTIONS.filter((s) => (isAdmin || !s.adminOnly) && (driveOn || !s.driveOnly)).map((s) => (
          <NavTile
            key={s.key}
            icon={s.icon}
            title={s.title}
            subtitle={s.key === "schedules" && pending > 0 ? `${pending} pending` : s.subtitle}
            accent={s.accent}
            onClick={() => onOpen(s.key)}
          />
        ))}
      </motion.div>
    </div>
  );
}
