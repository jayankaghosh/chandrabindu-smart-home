"use client";

import { useState } from "react";
import { Activity, X } from "lucide-react";

/** A mains voltage problem in progress, pushed by the gateway's `quality` SSE event. */
export type QualityState = { type: "low" | "high" | "sag"; voltage: number; start: number } | null;

const LABEL = { low: "Low voltage", high: "High voltage", sag: "Voltage dip" };

// Slim strip on every screen while the mains voltage is out of range, with the
// live reading. Closing it hides it until the next problem. Sits below the
// screensaver, lock and setup overlays.
export default function PowerQualityBanner({ quality }: { quality: QualityState }) {
  const [closed, setClosed] = useState<number | null>(null);
  if (!quality || closed === quality.start) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-2 z-[75] flex justify-center px-3">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-amber-500/95 py-1 pl-3 pr-1 text-sm font-medium text-white shadow-lg backdrop-blur">
        <Activity size={14} />
        <span className="tabular-nums">
          {LABEL[quality.type]}: {quality.voltage} V
        </span>
        <button onClick={() => setClosed(quality.start)} aria-label="Hide until the next voltage problem" className="rounded-full p-1 hover:bg-white/20">
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
