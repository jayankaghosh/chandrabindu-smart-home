"use client";

import { useRef } from "react";

// Long-press (500 ms hold, touch or mouse) or right-click calls onLong. The
// click that follows a long-press is swallowed so the tile doesn't also toggle.
// Pass undefined to disable. Spread the result onto the wrapper element.
export function useLongPress(onLong: (() => void) | undefined) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longFired = useRef(false);
  const startPt = useRef<{ x: number; y: number } | null>(null);

  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (!onLong) return;
      longFired.current = false;
      startPt.current = { x: e.clientX, y: e.clientY };
      clearTimer();
      timer.current = setTimeout(() => {
        longFired.current = true;
        onLong();
      }, 500);
    },
    // Cancel if the pointer drifts (a scroll or drag, not a hold).
    onPointerMove: (e: React.PointerEvent) => {
      if (!startPt.current) return;
      if (Math.abs(e.clientX - startPt.current.x) > 10 || Math.abs(e.clientY - startPt.current.y) > 10) clearTimer();
    },
    onPointerUp: clearTimer,
    onPointerLeave: clearTimer,
    onPointerCancel: clearTimer,
    onClickCapture: (e: React.MouseEvent) => {
      if (longFired.current) {
        e.preventDefault();
        e.stopPropagation();
        longFired.current = false;
      }
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (!onLong) return;
      e.preventDefault();
      onLong();
    },
  };
}
