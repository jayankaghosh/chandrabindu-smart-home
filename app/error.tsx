"use client";

import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";

const KEY = "error-reload";

// A page left open across a hub update asks for code that is no longer there. Loading
// the page again fixes that, so do it once by itself; anything else gets a button.
export default function ErrorPage({ error }: { error: Error }) {
  const [reloading, setReloading] = useState(true);
  useEffect(() => {
    const stale = error.name === "ChunkLoadError" || /loading (css )?chunk/i.test(error.message);
    let last = Date.now(); // no storage: never reload by itself, it could go round for ever
    try {
      last = Number(sessionStorage.getItem(KEY));
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {}
    if (stale && Date.now() - last > 60_000) location.reload();
    else setReloading(false);
  }, [error]);

  if (reloading) return null;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center text-slate-700 dark:text-slate-200">
      <p className="text-lg font-medium">Something went wrong on this page.</p>
      <button autoFocus onClick={() => location.reload()} className="btn-primary">
        <RotateCw size={18} /> Load it again
      </button>
    </div>
  );
}
