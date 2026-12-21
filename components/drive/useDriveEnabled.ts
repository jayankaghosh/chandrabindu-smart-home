"use client";

import { useEffect, useState } from "react";
import { getStatus } from "./driveApi";

/** Whether the hub has a drive set up (any signed-in user may see the entry point). */
export function useDriveEnabled(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    getStatus().then((s) => setOn(s.enabled)).catch(() => setOn(false));
  }, []);
  return on;
}
