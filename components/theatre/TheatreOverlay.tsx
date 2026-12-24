"use client";

import dynamic from "next/dynamic";
import type { useHomeData } from "../useHomeData";

// Fetched only when Theatre is opened: it brings the film reader with it.
const Theatre = dynamic(() => import("./Theatre"), { ssr: false });

export default function TheatreOverlay({ username, data, onClose }: { username: string; data: ReturnType<typeof useHomeData>; onClose: () => void }) {
  const { statusByDevice, favourites, locked, sendCommand } = data;
  return <Theatre username={username} house={{ rooms: data.rooms ?? [], statusByDevice, favourites, locked, sendCommand }} onClose={onClose} />;
}
