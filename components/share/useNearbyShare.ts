"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { ShareClient } from "./shareClient";

/** One ShareClient per mounted screen; leaves the hub on unmount. */
export function useNearbyShare() {
  const ref = useRef<ShareClient | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    // created here so the dev double mount (mount, cleanup, mount) gets a fresh client
    const c = new ShareClient();
    ref.current = c;
    const on = () => bump();
    for (const e of ["state", "peers", "files"]) c.addEventListener(e, on);
    bump();
    return () => {
      for (const e of ["state", "peers", "files"]) c.removeEventListener(e, on);
      c.leave();
      ref.current = null;
    };
  }, []);
  const c = ref.current;
  return {
    client: c,
    state: c?.state ?? null,
    peers: c?.peers ?? [],
    files: c?.files ?? [],
    start: useCallback((role: "send" | "receive", name?: string) => ref.current?.start(role, name), []),
  };
}
