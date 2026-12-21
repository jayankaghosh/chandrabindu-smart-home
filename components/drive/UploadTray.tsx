"use client";

import { Check, X, AlertCircle } from "lucide-react";
import type { UploadItem } from "./uploadQueue";

export default function UploadTray({ items, onCancel, onClear }: { items: UploadItem[]; onCancel: (id: string) => void; onClear: () => void }) {
  if (!items.length) return null;
  const busy = items.some((i) => i.status === "queued" || i.status === "uploading");
  return (
    <div className="card fixed bottom-4 right-4 z-[60] w-[min(22rem,calc(100vw-2rem))] space-y-2 p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{busy ? "Uploading" : "Uploads"}</p>
        {!busy && (
          <button onClick={onClear} className="text-xs text-slate-500 hover:underline">
            Clear
          </button>
        )}
      </div>
      <ul className="max-h-60 space-y-2 overflow-auto">
        {items.map((i) => (
          <li key={i.id} className="text-xs">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">{i.name}</span>
              {i.status === "done" && <Check size={14} className="text-emerald-500" />}
              {i.status === "failed" && <AlertCircle size={14} className="text-red-500" />}
              {(i.status === "queued" || i.status === "uploading") && (
                <button onClick={() => onCancel(i.id)} aria-label={`Cancel ${i.name}`} className="text-slate-400 hover:text-slate-600">
                  <X size={14} />
                </button>
              )}
              {i.status === "cancelled" && <span className="text-slate-400">Cancelled</span>}
            </div>
            {i.status === "uploading" && (
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${i.size ? Math.min(100, (i.loaded / i.size) * 100) : 100}%` }} />
              </div>
            )}
            {i.status === "failed" && <p className="mt-0.5 text-red-500">{i.error}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
