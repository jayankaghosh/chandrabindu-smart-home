"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowDownAZ, ArrowUpAZ, ChevronRight, Download, File as FileIcon, FileText, Film, Folder, FolderPlus, Image as ImageIcon,
  LayoutGrid, List, Loader2, Music, MoreVertical, Pencil, Search, Trash2, Upload, Users, FolderInput, HardDrive,
} from "lucide-react";
import {
  DriveError, deleteEntry, fileUrl, listDir, makeFolder, moveEntry, renameEntry, searchDrive, setShared, thumbUrl, uploadFile,
  type DriveEntry, type DriveKind, type Scope, type Sort,
} from "./driveApi";
import { createQueue, type UploadItem } from "./uploadQueue";
import { More, useSome } from "../More";
import { driveUrl, fileKey, go, leave, readDrive, type DriveFolder } from "../pages";
import { usePageTitle } from "../pageTitle";
import DriveSheet from "./DriveSheet";
import DriveViewer, { fmtSize } from "./DriveViewer";
import FolderPicker from "./FolderPicker";
import LanOnly from "./LanOnly";
import UploadTray from "./UploadTray";

const KINDS: { key: string; label: string }[] = [
  { key: "all", label: "All" }, { key: "folder", label: "Folders" }, { key: "image", label: "Images" }, { key: "video", label: "Video" },
  { key: "audio", label: "Audio" }, { key: "pdf", label: "PDF" }, { key: "text", label: "Text" }, { key: "other", label: "Other" },
];
const ICONS: Record<DriveKind, typeof FileIcon> = { folder: Folder, image: ImageIcon, video: Film, audio: Music, pdf: FileText, text: FileText, other: FileIcon };

function Thumb({ entry, big }: { entry: DriveEntry; big: boolean }) {
  const [bad, setBad] = useState(false);
  const Icon = ICONS[entry.kind];
  const box = big ? "h-24 w-full" : "h-10 w-10";
  if ((entry.kind === "image" || entry.kind === "video") && !bad)
    return <img src={thumbUrl(entry.path)} alt="" loading="lazy" onError={() => setBad(true)} className={`${box} shrink-0 rounded-xl object-cover`} />;
  return (
    <span className={`${box} flex shrink-0 items-center justify-center rounded-xl bg-slate-900/5 dark:bg-white/10 ${entry.kind === "folder" ? "text-amber-500" : "text-slate-500 dark:text-slate-300"}`}>
      <Icon size={big ? 34 : 20} />
    </span>
  );
}

type Sheet = { type: "rename" | "delete" | "move"; entry: DriveEntry } | { type: "folder" } | null;

export default function DriveBrowser({ username, isAdmin }: { username: string; isAdmin: boolean }) {
  // The address names the folder. The last one stays while this fades out for another page.
  const pathname = usePathname();
  const folder = useRef<DriveFolder>({ scope: "mine", path: "" });
  folder.current = readDrive(pathname) ?? folder.current;
  const { scope, path } = folder.current;
  const view = useSearchParams().get("v");
  const [kind, setKind] = useState("all");
  const [sort, setSort] = useState<Sort>("name");
  const [order, setOrder] = useState<"asc" | "desc">("asc");
  const [grid, setGrid] = useState(true);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [data, setData] = useState<{ entries: DriveEntry[]; path: string; canWrite: boolean } | null>(null);
  const [error, setError] = useState<DriveError | null>(null);
  const [actionError, setActionError] = useState<string | null>(null); // a failed action: inline only, the browser stays usable
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [menu, setMenu] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [drag, setDrag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [n, more, fromStart] = useSome(60);

  const queue = useMemo(() => createQueue<File>({ concurrency: 2, upload: uploadFile }), []);
  useEffect(() => {
    let done = 0;
    return queue.subscribe((items) => {
      setUploads(items);
      const n = items.filter((i) => i.status === "done").length;
      if (n > done) setTick((t) => t + 1);
      done = n;
    });
  }, [queue]);

  useEffect(() => {
    setGrid(localStorage.getItem("drive-view") !== "list");
  }, []);
  useEffect(() => localStorage.setItem("drive-view", grid ? "grid" : "list"), [grid]);
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => { setQ(""); setDq(""); }, [scope, path]);
  useEffect(fromStart, [scope, path, kind, sort, order, dq]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    const req = dq ? searchDrive(scope, dq, kind).then((d) => ({ entries: d.entries, path, canWrite: false })) : listDir(scope, path, kind, sort, order);
    req
      .then((d) => { if (live) { setData(d); setError(null); } })
      .catch((e) => { if (live) setError(e instanceof DriveError ? e : new DriveError("Something went wrong", 0)); })
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [scope, path, kind, sort, order, dq, tick]);

  const reload = () => { setActionError(null); setTick((t) => t + 1); };
  const goTo = (s: Scope, p: string) => { go(driveUrl(s, p)); setQ(""); };
  const viewer = view === null ? undefined : data?.entries.find((e) => e.kind !== "folder" && fileKey(e.path) === view);
  const here = data?.path ?? path;
  usePageTitle(readDrive(pathname) ? viewer?.name ?? (path.split("/").pop() || "Drive") : undefined);
  const canEdit = (e: DriveEntry) => isAdmin || e.owner === username;
  // The root and each person's top-level folder can't be renamed, moved or deleted.
  const structural = (e: DriveEntry) => !e.path.includes("/") && e.owner !== "house";
  // Sharing applies inside a person's folder, never to their top-level folder or house items.
  const canShare = (e: DriveEntry) => canEdit(e) && e.owner !== "house" && e.path.includes("/");
  const toggleShare = (e: DriveEntry) =>
    setShared(e.path, !e.shared).then(reload).catch((err) => setActionError(err instanceof DriveError ? err.message : "Something went wrong"));
  const open = (e: DriveEntry) => {
    if (e.kind === "folder") goTo(scope, e.path);
    else go(`${driveUrl(scope, path)}?v=${fileKey(e.path)}`);
  };
  const addFiles = (files: FileList | File[]) => {
    if (data?.canWrite && files.length) queue.add(Array.from(files), here);
  };

  const rootLabel = scope === "mine" ? "My Drive" : "Shared Drive";
  const crumbs = useMemo(() => {
    const segs = here ? here.split("/") : [];
    const skip = scope === "mine" ? 1 : 0;
    return segs.slice(skip).map((s, i) => ({ name: s, path: segs.slice(0, skip + i + 1).join("/") }));
  }, [here, scope]);

  if (error?.lanOnly) return <LanOnly lanUrl={error.lanUrl} scope={scope} path={here} />;
  if (error?.notConnected)
    return (
      <div className="card flex flex-col items-center gap-3 p-10 text-center">
        <HardDrive size={30} className="text-slate-400" />
        <p className="text-base font-medium text-slate-800 dark:text-slate-100">The drive isn&apos;t connected</p>
      </div>
    );

  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm font-medium transition ${on ? "bg-brand-500 text-white" : "bg-white/50 text-slate-700 hover:bg-white/70 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.1]"}`;

  return (
    <div
      onDragOver={(e) => { if (data?.canWrite) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
      className={`space-y-4 rounded-3xl ${drag ? "ring-2 ring-brand-500" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button className={chip(scope === "mine")} onClick={() => goTo("mine", "")}>My Drive</button>
        <button className={chip(scope === "shared")} onClick={() => goTo("shared", "")}>Shared Drive</button>
        <div className="relative ml-auto min-w-[10rem] flex-1 sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${rootLabel}`} aria-label="Search" className="field pl-9" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Folder" className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-sm text-slate-600 dark:text-slate-300">
          <button onClick={() => goTo(scope, "")} className="font-medium hover:underline">{rootLabel}</button>
          {crumbs.map((c) => (
            <span key={c.path} className="flex items-center gap-1">
              <ChevronRight size={14} className="text-slate-400" />
              <button onClick={() => goTo(scope, c.path)} className="hover:underline">{c.name}</button>
            </span>
          ))}
        </nav>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by" className="field w-auto py-1.5">
          <option value="name">Name</option><option value="date">Date</option><option value="size">Size</option><option value="type">Type</option>
        </select>
        <button className="icon-btn" aria-label={order === "asc" ? "Ascending" : "Descending"} onClick={() => setOrder(order === "asc" ? "desc" : "asc")}>
          {order === "asc" ? <ArrowDownAZ size={16} /> : <ArrowUpAZ size={16} />}
        </button>
        <button className="icon-btn" aria-label={grid ? "List view" : "Grid view"} onClick={() => setGrid(!grid)}>
          {grid ? <List size={16} /> : <LayoutGrid size={16} />}
        </button>
        {data?.canWrite && (
          <>
            <button className="btn-ghost inline-flex items-center gap-1.5" onClick={() => setSheet({ type: "folder" })}>
              <FolderPlus size={16} /> New folder
            </button>
            <button className="btn-primary inline-flex items-center gap-1.5" onClick={() => picker.current?.click()}>
              <Upload size={16} /> Upload
            </button>
            <input ref={picker} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files ?? []); e.target.value = ""; }} />
          </>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button key={k.key} className={chip(kind === k.key)} onClick={() => setKind(k.key)}>{k.label}</button>
        ))}
      </div>

      {error && !error.lanOnly && <p className="text-sm text-red-500">{error.message}</p>}
      {actionError && <p className="text-sm text-red-500">{actionError}</p>}
      {loading && !data && <Loader2 size={22} className="animate-spin text-slate-400" />}
      {data && data.entries.length === 0 && !loading && (
        <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{dq ? "Nothing found" : "This folder is empty"}</p>
      )}

      <div className={grid ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" : "space-y-1.5"}>
        {data?.entries.slice(0, n).map((e) => (
          <div key={e.path} className={`card relative ${grid ? "p-2.5" : "flex items-center gap-3 px-3 py-2"}`}>
            <button onClick={() => open(e)} className={`min-w-0 text-left ${grid ? "block w-full" : "flex flex-1 items-center gap-3"}`}>
              <Thumb entry={e} big={grid} />
              <span className={`min-w-0 ${grid ? "mt-2 block" : "flex-1"}`}>
                <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{e.name}{e.shared && <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-brand-500/15 px-1.5 py-0.5 align-middle text-[10px] font-medium text-brand-600 dark:text-brand-300"><Users size={10} /> Shared</span>}</span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {e.kind === "folder" ? "Folder" : fmtSize(e.size)} · {new Date(e.mtime).toLocaleDateString()}
                  {dq && e.parent ? ` · ${e.parent}` : ""}
                </span>
              </span>
            </button>
            <button
              aria-label={`Actions for ${e.name}`}
              onClick={() => setMenu(menu === e.path ? null : e.path)}
              className={`icon-btn ${grid ? "absolute right-3.5 top-3.5 bg-white/70 dark:bg-black/40" : ""}`}
            >
              <MoreVertical size={16} />
            </button>
            {menu === e.path && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenu(null)} />
                <ul className="card absolute right-2 top-12 z-20 w-56 space-y-0.5 p-1.5 text-sm" onClick={() => setMenu(null)}>
                  <MenuItem icon={ChevronRight} label="Open" onClick={() => open(e)} />
                  {e.kind !== "folder" && (
                    <li>
                      <a href={fileUrl(e.path, true)} download={e.name} className="flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-slate-900/5 dark:hover:bg-white/10">
                        <Download size={15} /> Download
                      </a>
                    </li>
                  )}
                  {canShare(e) && (
                    <li>
                      <button
                        role="switch"
                        aria-checked={!!e.shared}
                        disabled={!!e.sharedVia}
                        onClick={() => toggleShare(e)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-900/5 disabled:opacity-60 dark:hover:bg-white/10"
                      >
                        <Users size={15} className="shrink-0" />
                        <span className="min-w-0 flex-1">
                          {e.sharedVia ? `Shared by folder ${e.sharedVia.split("/").pop()}` : "Visible to everyone in the house"}
                        </span>
                        <span className={`relative h-4 w-7 shrink-0 rounded-full transition ${e.shared ? "bg-brand-500" : "bg-slate-400/50"}`}>
                          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${e.shared ? "left-3.5" : "left-0.5"}`} />
                        </span>
                      </button>
                    </li>
                  )}
                  {canEdit(e) && !structural(e) && (
                    <>
                      <MenuItem icon={Pencil} label="Rename" onClick={() => setSheet({ type: "rename", entry: e })} />
                      <MenuItem icon={FolderInput} label="Move" onClick={() => setSheet({ type: "move", entry: e })} />
                      <MenuItem icon={Trash2} label="Delete" danger onClick={() => setSheet({ type: "delete", entry: e })} />
                    </>
                  )}
                </ul>
              </>
            )}
          </div>
        ))}
        {data && n < data.entries.length && <More drawn={n} onMore={more} />}
      </div>

      {viewer && <DriveViewer entry={viewer} onClose={() => leave(driveUrl(scope, path))} />}
      {sheet && (
        <EntrySheet
          sheet={sheet}
          scope={scope}
          here={here}
          username={username}
          isAdmin={isAdmin}
          onClose={() => setSheet(null)}
          onDone={() => { setSheet(null); reload(); }}
        />
      )}
      <UploadTray items={uploads} onCancel={queue.cancel} onClear={queue.clearFinished} />
    </div>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }: { icon: typeof FileIcon; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <li>
      <button onClick={onClick} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-900/5 dark:hover:bg-white/10 ${danger ? "text-red-600 dark:text-red-400" : ""}`}>
        <Icon size={15} /> {label}
      </button>
    </li>
  );
}

/** New folder, rename, move and delete-with-confirm. */
function EntrySheet({ sheet, scope, here, username, isAdmin, onClose, onDone }: {
  sheet: NonNullable<Sheet>; scope: Scope; here: string; username: string; isAdmin: boolean; onClose: () => void; onDone: () => void;
}) {
  const [name, setName] = useState(sheet.type === "rename" ? sheet.entry.name : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await fn(); onDone(); } catch (e) { setError((e as Error).message); setBusy(false); }
  }, [onDone]);

  if (sheet.type === "move") {
    // Everyone moves within their own space; admins may use the whole drive.
    const start = isAdmin ? (scope === "shared" ? "" : username) : username;
    return (
      <FolderPicker
        scope={isAdmin ? "shared" : "mine"}
        start={start}
        exclude={sheet.entry.path}
        error={error}
        onClose={onClose}
        onPick={(dir) => run(() => moveEntry(sheet.entry.path, dir))}
      />
    );
  }
  if (sheet.type === "delete") {
    const e = sheet.entry;
    return (
      <DriveSheet title={`Delete ${e.name}?`} onClose={onClose}>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
          {e.kind === "folder" ? "This folder and everything in it will be deleted." : "This file will be deleted."} This can&apos;t be undone.
        </p>
        {error && <p className="mb-2 text-sm text-red-500">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button disabled={busy} className="btn-primary !bg-red-600" onClick={() => run(() => deleteEntry(e.path))}>Delete</button>
        </div>
      </DriveSheet>
    );
  }
  const isFolder = sheet.type === "folder";
  return (
    <DriveSheet title={isFolder ? "New folder" : "Rename"} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          run(() => (isFolder ? makeFolder(here, name) : renameEntry(sheet.entry.path, name)));
        }}
      >
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" className="field" />
        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy || !name.trim()} className="btn-primary">{isFolder ? "Create" : "Rename"}</button>
        </div>
      </form>
    </DriveSheet>
  );
}
