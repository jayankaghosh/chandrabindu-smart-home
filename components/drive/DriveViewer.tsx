"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { fileUrl, type DriveEntry } from "./driveApi";
import DriveSheet from "./DriveSheet";
import { dayTimeText } from "../clock";

const MB = 1024 * 1024;
export const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < MB ? `${(n / 1024).toFixed(0)} KB` : n < 1024 * MB ? `${(n / MB).toFixed(1)} MB` : `${(n / MB / 1024).toFixed(2)} GB`);

function TextPreview({ path }: { path: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    // Only the first megabyte.
    fetch(fileUrl(path), { headers: { Range: `bytes=0-${MB - 1}` } })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("Couldn't read this file"))))
      .then(setText)
      .catch((e) => setText(e.message));
  }, [path]);
  if (text === null) return <Loader2 size={20} className="animate-spin text-slate-400" />;
  return <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-900/5 p-3 text-xs text-slate-800 dark:bg-white/5 dark:text-slate-200">{text}</pre>;
}

export default function DriveViewer({ entry, onClose }: { entry: DriveEntry; onClose: () => void }) {
  const url = fileUrl(entry.path);
  let body;
  switch (entry.kind) {
    case "image":
      body = <img src={url} alt={entry.name} className="mx-auto max-h-[70vh] rounded-xl object-contain" />;
      break;
    case "video":
      body = <video src={url} controls className="mx-auto max-h-[70vh] w-full rounded-xl bg-black" />;
      break;
    case "audio":
      body = <audio src={url} controls className="w-full" />;
      break;
    case "pdf":
      body = <iframe src={url} title={entry.name} className="h-[70vh] w-full rounded-xl bg-white" />;
      break;
    case "text":
      body = <TextPreview path={entry.path} />;
      break;
    default:
      body = (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No preview for this kind of file.
        </p>
      );
  }
  return (
    <DriveSheet title={entry.name} onClose={onClose} wide>
      <div className="space-y-4">
        {body}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {fmtSize(entry.size)} · {dayTimeText(entry.mtime, true)} · {entry.owner === "house" ? "House" : entry.owner}
          </span>
          <a href={fileUrl(entry.path, true)} download={entry.name} className="btn-primary inline-flex items-center gap-1.5">
            <Download size={15} /> Download
          </a>
        </div>
      </div>
    </DriveSheet>
  );
}
