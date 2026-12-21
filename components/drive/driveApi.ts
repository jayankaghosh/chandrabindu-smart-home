// Browser-side helpers for the hub's /api/drive routes.

export type DriveKind = "folder" | "image" | "video" | "audio" | "pdf" | "text" | "other";
export type DriveEntry = { path: string; name: string; parent: string; owner: string; kind: DriveKind; size: number; mtime: number };
export type Scope = "mine" | "shared";
export type Sort = "name" | "date" | "size" | "type";
export type DriveStatus = { enabled: boolean; connected: boolean; lanUrl: string | null };

export class DriveError extends Error {
  status: number;
  lanUrl?: string | null;
  offset?: number;
  constructor(message: string, status: number, extra: { lanUrl?: string | null; offset?: number } = {}) {
    super(message);
    this.status = status;
    this.lanUrl = extra.lanUrl;
    this.offset = extra.offset;
  }
  get lanOnly() { return this.status === 403 && this.lanUrl !== undefined; }
  get notConnected() { return this.status === 503; }
}

async function toError(r: Response): Promise<DriveError> {
  const body = await r.json().catch(() => ({}));
  const lanOnly = r.status === 403 && body?.error === "lanOnly";
  return new DriveError(body?.error || "Something went wrong", r.status, { lanUrl: lanOnly ? (body.lanUrl ?? null) : undefined, offset: body?.offset });
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  if (!r.ok) throw await toError(r);
  return r.json();
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const qs = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]).toString();

export const getStatus = () => call<DriveStatus>("/api/drive/status");

export const listDir = (scope: Scope, path: string, kind: string, sort: Sort, order: "asc" | "desc") =>
  call<{ entries: DriveEntry[]; path: string; canWrite: boolean }>(`/api/drive/list?${qs({ scope, path, kind: kind === "all" ? undefined : kind, sort, order })}`);

export const searchDrive = (scope: Scope, q: string, kind: string) =>
  call<{ entries: DriveEntry[] }>(`/api/drive/search?${qs({ scope, q, kind: kind === "all" ? undefined : kind })}`);

export const makeFolder = (path: string, name: string) => call<{ ok: true; path: string }>("/api/drive/folder", json("POST", { path, name }));
export const renameEntry = (path: string, name: string) => call<{ ok: true; path: string }>("/api/drive/entry", json("PATCH", { path, name }));
export const moveEntry = (path: string, to: string) => call<{ ok: true; path: string }>("/api/drive/entry", json("PATCH", { path, to }));
export const deleteEntry = (path: string) => call<{ ok: true }>("/api/drive/entry", json("DELETE", { path }));

export const fileUrl = (path: string, download = false) => `/api/drive/file?${qs({ path, download: download ? "1" : undefined })}`;
export const thumbUrl = (path: string) => `/api/drive/thumb?${qs({ path })}`;

/** Where to open this folder on the home Wi-Fi. */
export const lanLink = (lanUrl: string, path: string) => lanUrl.replace(/\/$/, "") + (path ? `?drivePath=${encodeURIComponent(path)}` : "");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function putChunk(id: string, offset: number, blob: Blob, onSent: (n: number) => void, signal: AbortSignal): Promise<{ offset?: number; done: boolean }> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", `/api/drive/upload/${id}?offset=${offset}`);
    x.upload.onprogress = (e) => onSent(e.loaded);
    x.onload = () => {
      let body: any = {};
      try { body = JSON.parse(x.responseText); } catch { /* not json */ }
      if (x.status >= 200 && x.status < 300) return resolve(body);
      reject(new DriveError(body?.error || "Upload failed", x.status, { offset: body?.offset }));
    };
    x.onerror = () => reject(new DriveError("Connection lost", 0));
    x.onabort = () => reject(new DriveError("Cancelled", 0));
    signal.addEventListener("abort", () => x.abort(), { once: true });
    x.send(blob);
  });
}

/** Upload one file in chunks. A failed chunk is retried 3 times, first asking the hub where the file really ends. */
export async function uploadFile(file: File, dir: string, onProgress: (loaded: number) => void, signal: AbortSignal): Promise<void> {
  const start = await call<{ uploadId: string; chunkSize: number; offset: number }>("/api/drive/upload", json("POST", { dir, name: file.name, size: file.size }));
  let offset = start.offset;
  let failures = 0;
  for (let finished = false; !finished; ) {
    const end = Math.min(file.size, offset + start.chunkSize);
    try {
      const res = await putChunk(start.uploadId, offset, file.slice(offset, end), (n) => onProgress(offset + n), signal);
      failures = 0;
      if (res.done) finished = true;
      else offset = res.offset ?? end;
    } catch (e) {
      const status = e instanceof DriveError ? e.status : 0;
      const fatal = status >= 400 && status < 500 && status !== 409 && status !== 413;
      if (signal.aborted || fatal || ++failures > 3) throw e;
      await sleep(500 * 2 ** (failures - 1));
      offset = (await call<{ offset: number }>(`/api/drive/upload/${start.uploadId}`)).offset;
    }
  }
  onProgress(file.size);
}
