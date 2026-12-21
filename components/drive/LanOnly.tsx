"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { lanLink, type Scope } from "./driveApi";

/** Shown when the hub refuses a LAN-only feature away from home. Falls back to /api/net for the home address; `href` overrides the Drive link. */
export default function LanOnly({ lanUrl, scope, path = "", href }: { lanUrl?: string | null; scope?: Scope; path?: string; href?: string }) {
  const [url, setUrl] = useState<string | null>(lanUrl ?? null);
  useEffect(() => {
    if (lanUrl) return setUrl(lanUrl);
    fetch("/api/net").then((r) => r.json()).then((d) => setUrl(d.lanUrl ?? null)).catch(() => {});
  }, [lanUrl]);
  return (
    <div className="card flex flex-col items-center gap-3 p-10 text-center">
      <WifiOff size={30} className="text-slate-400" />
      <p className="text-base font-medium text-slate-800 dark:text-slate-100">Only available on the home Wi-Fi</p>
      {url && (
        <a href={href ?? lanLink(url, scope ?? "mine", path)} className="btn-primary">
          Open on home Wi-Fi
        </a>
      )}
    </div>
  );
}
