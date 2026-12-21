"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Folder, Loader2 } from "lucide-react";
import { listDir, type Scope } from "./driveApi";
import DriveSheet from "./DriveSheet";

/** Pick a destination folder to move something into. Starts in `start` and can't enter `exclude`. */
export default function FolderPicker({ scope, start, exclude, error: moveError, onPick, onClose }: { scope: Scope; start: string; exclude: string; error?: string | null; onPick: (dir: string) => void; onClose: () => void }) {
  const [path, setPath] = useState(start);
  const [dirs, setDirs] = useState<{ name: string; path: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDirs(null);
    listDir(scope, path, "folder", "name", "asc")
      .then((d) => setDirs(d.entries.filter((e) => e.path !== exclude)))
      .catch((e) => setError(e.message));
  }, [scope, path, exclude]);
  const up = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : scope === "shared" ? "" : null;
  return (
    <DriveSheet title="Move to" onClose={onClose}>
      <div className="space-y-2">
        <p className="truncate text-xs text-slate-500">/{path}</p>
        {up !== null && path !== "" && (
          <button onClick={() => setPath(up)} className="btn-ghost inline-flex items-center gap-1.5 text-sm">
            <ChevronLeft size={15} /> Up
          </button>
        )}
        {(moveError || error) && <p className="text-sm text-red-500">{moveError || error}</p>}
        {!dirs && !error && <Loader2 size={18} className="animate-spin text-slate-400" />}
        <ul className="space-y-1">
          {dirs?.map((d) => (
            <li key={d.path}>
              <button onClick={() => setPath(d.path)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-900/5 dark:hover:bg-white/10">
                <Folder size={16} className="text-amber-500" /> {d.name}
              </button>
            </li>
          ))}
          {dirs?.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">No folders here</li>}
        </ul>
        <button onClick={() => onPick(path)} className="btn-primary w-full">
          Move here
        </button>
      </div>
    </DriveSheet>
  );
}
