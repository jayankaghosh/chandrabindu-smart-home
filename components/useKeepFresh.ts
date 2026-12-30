import { useEffect } from "react";

const EVERY_MS = 10 * 60_000;

/**
 * A screen left open for weeks: read the rooms again every ten minutes while it
 * shows, or as soon as it shows again after longer than that.
 */
export function useKeepFresh(load: () => void) {
  useEffect(() => {
    let last = Date.now();
    const check = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < EVERY_MS) return;
      last = Date.now();
      load();
    };
    const t = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, [load]);
}
