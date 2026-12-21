# Home Drive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A household file library on the hub (`DRIVE_ROOT`), usable only from the home network, with My Drive / Shared Drive, search, viewing, chunked uploads, in the web app (Sleek + Nebula), Android phone and TV, iOS and macOS.

**Architecture:** Pure, tested libs on the hub (`lib/lanNet.ts`, `lib/drivePaths.ts`, `lib/driveIndex.ts`, `lib/driveUpload.ts`, `lib/httpRange.ts`) behind thin route handlers under `app/api/drive/`. Native apps learn the hub's LAN address from `/api/metadata`, probe it, and send all Drive traffic there. Each client gets a native Drive screen with its platform's viewers.

**Tech Stack:** Next 14 route handlers + node:test; React/Tailwind/framer (Sleek, Nebula); Kotlin/Compose + OkHttp + Media3 (Android); SwiftUI + AVKit/PDFKit/QuickLook (iOS); AppKit + WKWebView (macOS).

**Spec:** `docs/superpowers/specs/2026-12-21-files-and-sharing-design.md` (Part 1 and "Shared foundation"). Nearby Share (Part 2) gets its own plan after this ships.

## Global Constraints

- Drive endpoints: `guard()` (any signed-in role) AND home network only, else 403 `{error:"lanOnly"}`.
- "Home" = `X-Real-IP` inside one of the hub's LAN IPv4 subnets (from `os.networkInterfaces()`, or `.env` `LAN_SUBNETS` comma-separated CIDRs), never `127.0.0.0/8` or `100.64.0.0/10`. In dev (`NODE_ENV !== "production"`) a request with no `X-Real-IP` is home.
- `/api/metadata` adds `lanUrl` = `.env` `HUB_LAN_URL` or `http://<first LAN IPv4>`.
- `DRIVE_ROOT` unset → feature off (`/api/drive/status` `{enabled:false}`, clients hide it). Root missing or empty dir → `{enabled:true, connected:false}`, "The drive isn't connected", uploads refused 503.
- Owner of a path = its first segment if that is a known username (admin account or `config.users[]`), else `"house"`. Write (upload into, new folder, rename, move, delete) allowed when owner === session username, or session role is `admin` (house folders: admins only).
- Paths: relative, `/`-separated; resolved with `path.resolve` + `fs.realpathSync` and must stay under `realpath(DRIVE_ROOT)`; names may not be empty, `.`, `..`, contain `/`, `\0`, or start with `.uploads`. Dotfiles are hidden from listings.
- Upload: `chunkSize` 32 MiB; never overwrite (`name (2).ext`); partials in `DRIVE_ROOT/.uploads/<id>.part` + `<id>.json`; idle partials dropped after 24 h.
- Viewable kinds: image `jpg jpeg png gif webp heic heif bmp`; video `mp4 m4v mov webm mkv`; audio `mp3 m4a aac wav flac ogg opus`; pdf `pdf`; text `txt md csv json log`. Everything else `other` (download only). Folders `folder`.
- Sort keys `name|date|size|type`, order `asc|desc`; folders always first.
- Log actions with `logAction`: `DRIVE_UPLOAD`, `DRIVE_FOLDER`, `DRIVE_RENAME`, `DRIVE_MOVE`, `DRIVE_DELETE` (user, path, size).
- Off-LAN copy, everywhere: **"Only available on the home Wi-Fi"**; web adds an "Open on home Wi-Fi" link to `lanUrl` + current path.
- Repo rules (CLAUDE.md): route files export only handlers/config; libs imported by tests have no extensionless relative runtime imports; no AI traces; never commit `data/`, `.env`, keystores, CLAUDE.md, `.claude/`; destructive tests on the sandbox hub, never the house. New Sleek feature needs a Nebula surface.

## Review Focus

1. A path that escapes the root via a symlink inside `DRIVE_ROOT`, or `%2e%2e` in the query: must 400/403, never serve. (Task 2 tests.)
2. A request arriving through Tailscale Serve (`X-Real-IP: 127.0.0.1`) or a spoofed `X-Real-IP` header sent straight to `:3000`: must be refused; the second needs Next bound to `127.0.0.1` (Task 7). (Task 1 tests.)
3. A resumed upload whose client offset disagrees with the bytes on disk: the hub answers 409 with the real offset, never appends out of place. (Task 4 tests.)
4. Two users uploading `photo.jpg` into the same folder at the same moment: both survive as `photo.jpg` and `photo (2).jpg`. (Task 4 tests.)
5. Range header edge cases (`bytes=-500`, `bytes=100-`, beyond EOF, multi-range): correct 206 or 416, never a crash. (Task 3 tests.)

---

### Task 1: Home-network check and the hub's LAN address

**Files:**
- Create: `lib/lanNet.ts`, `lib/lanGuard.ts`, `app/api/net/route.ts`
- Modify: `app/api/metadata/route.ts`
- Test: `tests/lanNet.test.mjs`

**Interfaces:**
- Produces (`lib/lanNet.ts`, pure, no runtime imports except `node:os` / `node:net`):
  - `parseCidr(s: string): { base: number; bits: number } | null`
  - `ipInCidr(ip: string, cidr: string): boolean` (IPv4, and `::ffff:a.b.c.d` mapped)
  - `lanSubnets(ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>, override?: string): string[]` (non-internal IPv4, skips `100.64.0.0/10`, uses `override` when non-empty)
  - `isHomeAddress(ip: string | null, subnets: string[], dev: boolean): boolean`
  - `lanUrlFrom(ifaces, envUrl?: string): string | null`
- Produces (`lib/lanGuard.ts`): `homeOnly(req: Request): NextResponse | null` (403 `{error:"lanOnly", lanUrl}` or null), `isHomeRequest(req: Request): boolean`, `hubLanUrl(): string | null`.
- `GET /api/net` (no auth) → `{home: boolean, lanUrl: string | null}`. `/api/metadata` adds `lanUrl`.

- [ ] **Step 1: Write the failing tests** in `tests/lanNet.test.mjs`:
  - `ipInCidr("192.168.69.10","192.168.68.0/22") === true`, `ipInCidr("192.168.72.1","192.168.68.0/22") === false`, `ipInCidr("::ffff:192.168.68.5","192.168.68.0/22") === true`.
  - `lanSubnets` on a fixture `{wlx:[{family:"IPv4",address:"192.168.68.68",netmask:"255.255.252.0",internal:false}], tailscale0:[{family:"IPv4",address:"100.105.37.38",netmask:"255.255.255.255",internal:false}], lo:[{family:"IPv4",address:"127.0.0.1",netmask:"255.0.0.0",internal:true}]}` → `["192.168.68.0/22"]`; with override `"10.0.0.0/8"` → `["10.0.0.0/8"]`.
  - `isHomeAddress("192.168.68.20",["192.168.68.0/22"],false) === true`; `"127.0.0.1"` → false; `"100.101.1.2"` → false; `null` → false; `null` with `dev=true` → true.
  - `lanUrlFrom(fixture) === "http://192.168.68.68"`; `lanUrlFrom(fixture,"http://hub.lan") === "http://hub.lan"`.
- [ ] **Step 2:** Run `node --test tests/lanNet.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `lib/lanNet.ts`, then `lib/lanGuard.ts` (reads `x-real-ip`, `process.env.LAN_SUBNETS`, `HUB_LAN_URL`, `NODE_ENV`), the `/api/net` route, and `lanUrl` in metadata.
- [ ] **Step 4:** Run `node --test tests/lanNet.test.mjs`. Expected: PASS. Run `npx tsc --noEmit`. Expected: no errors.
- [ ] **Step 5: Commit** `lib/lanNet.ts lib/lanGuard.ts app/api/net/route.ts app/api/metadata/route.ts tests/lanNet.test.mjs` - "Drive: home-network check and the hub's LAN address".

### Task 2: Drive paths, owners, permissions and file kinds

**Files:**
- Create: `lib/drivePaths.ts`
- Test: `tests/drivePaths.test.mjs`

**Interfaces:**
- Produces (pure except `node:fs`/`node:path`):
  - `type DriveKind = "folder"|"image"|"video"|"audio"|"pdf"|"text"|"other"`
  - `kindOf(name: string, isDir: boolean): DriveKind` (extension table from Global Constraints, case-insensitive)
  - `mimeOf(name: string): string` (a small table; `application/octet-stream` fallback)
  - `cleanRel(rel: string): string` (throws `DrivePathError` on `..`, empty, `\0`, `.uploads`; normalises slashes, strips leading `/`)
  - `resolveInRoot(root: string, rel: string, mustExist: boolean): string` (realpath check; throws `DrivePathError`)
  - `ownerOf(rel: string, users: string[]): string` (username or `"house"`)
  - `canWrite(rel: string, s: {username: string; role: "admin"|"user"}, users: string[]): boolean` (root `""` itself: false for everyone)
  - `uniqueName(dir: string, name: string): string` (`a.jpg` → `a (2).jpg` → `a (3).jpg`; no extension → `a (2)`)
  - `class DrivePathError extends Error { status: 400|403|404 }`

- [ ] **Step 1: Write the failing tests:** `kindOf("Movie.MKV",false)==="video"`, `kindOf("setup.exe",false)==="other"`, `kindOf("x",true)==="folder"`; `cleanRel("/joy//a.txt")==="joy/a.txt"`; `cleanRel("joy/../admin")` throws; in a temp root with `joy/` and a symlink `joy/out -> /etc`: `resolveInRoot(root,"joy/out/passwd",true)` throws status 403; `resolveInRoot(root,"joy/missing",true)` throws 404; `ownerOf("joy/x.pdf",["admin","joy"])==="joy"`, `ownerOf("Movies/x.mkv",["admin","joy"])==="house"`; `canWrite("joy/a",{username:"joy",role:"user"},U)===true`, `canWrite("mom/a",{username:"joy",role:"user"},U)===false`, `canWrite("mom/a",{username:"admin",role:"admin"},U)===true`, `canWrite("Movies/a",{username:"joy",role:"user"},U)===false`, `canWrite("",...admin)===false`; with `a.jpg` and `a (2).jpg` present, `uniqueName(dir,"a.jpg")==="a (3).jpg"`.
- [ ] **Step 2:** Run `node --test tests/drivePaths.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement `lib/drivePaths.ts`.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5: Commit** - "Drive: paths, owners, permissions and kinds".

### Task 3: Index, search, list and Range parsing

**Files:**
- Create: `lib/driveIndex.ts`, `lib/httpRange.ts`
- Test: `tests/driveIndex.test.mjs`, `tests/httpRange.test.mjs`

**Interfaces:**
- Consumes: `kindOf`, `ownerOf` (Task 2).
- Produces:
  - `type DriveEntry = { path: string; name: string; parent: string; owner: string; kind: DriveKind; size: number; mtime: number }`
  - `walk(root: string, users: string[]): DriveEntry[]` (skips dotfiles and `.uploads`; doesn't follow symlinks)
  - `fold(s: string): string` (lowercase, NFD with diacritics removed)
  - `searchEntries(all: DriveEntry[], q: string, opts: {scope: "mine"|"shared"; user: string; kind?: DriveKind; limit?: number}): DriveEntry[]` (every word must match `fold(path)`; score: all words in name > some in name > path only; tie → newer first; default limit 200)
  - `listEntries(all, parent: string, opts: {kind?; sort: "name"|"date"|"size"|"type"; order: "asc"|"desc"}): DriveEntry[]` (direct children; folders first)
  - `scopeRoot(scope, user): string` (`mine` → `user`; `shared` → `""`)
  - Index singleton: `getIndex(): DriveEntry[]` (walks on first use, re-walks when older than 10 min, or when `invalidate()` was called), `invalidate()`, `upsert(e)`, `removePrefix(path)`.
  - `parseRange(header: string | null, size: number): {start: number; end: number} | "unsatisfiable" | null` (single range only; multi-range → first range)

- [ ] **Step 1: Write the failing tests:**
  - Fixture entries `joy/Holiday Goa/beach.jpg`, `mom/Recipes/Dosa.pdf`, `Movies/Dune Part Two.mkv`, `joy/notes.txt`.
  - `searchEntries(all,"dune",{scope:"shared",user:"joy"})` → the movie first.
  - `searchEntries(all,"goa beach",{scope:"shared",user:"joy"})` → beach.jpg.
  - `searchEntries(all,"dosa",{scope:"mine",user:"joy"})` → `[]`.
  - `fold("Café")==="cafe"`, so `"cafe"` finds `Café.jpg`.
  - kind filter `video` returns only the mkv.
  - `listEntries` of `"joy"` sorted by name asc → folder `Holiday Goa` before `notes.txt`; by size desc orders files by size.
  - `walk` on a temp tree with `.uploads/x.part` and `.DS_Store` excludes both.
  - `parseRange("bytes=0-99",1000)` → `{0,99}`; `"bytes=100-"` → `{100,999}`; `"bytes=-500"` → `{500,999}`; `"bytes=2000-"` → `"unsatisfiable"`; `"bytes=0-1,5-9"` → `{0,1}`; `null` → `null`; `"junk"` → `null`.
- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Implement both libs.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** - "Drive: index, search, listing and Range parsing".

### Task 4: Chunked, resumable uploads

**Files:**
- Create: `lib/driveUpload.ts`
- Test: `tests/driveUpload.test.mjs`

**Interfaces:**
- Consumes: `resolveInRoot`, `uniqueName`, `cleanRel` (Task 2).
- Produces:
  - `CHUNK_SIZE = 32 * 1024 * 1024`
  - `startUpload(root: string, req: {dir: string; name: string; size: number; user: string}): {uploadId: string; chunkSize: number; offset: 0}`
  - `uploadStatus(root, id): {offset: number; size: number} | null`
  - `appendChunk(root, id, offset: number, body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>, user: string): Promise<{offset: number; done: false} | {done: true; path: string; size: number}>` (throws `UploadError` 409 `{offset}` when `offset` ≠ bytes on disk, 403 when the user isn't the starter, 413 when it would exceed `size`)
  - `cleanStale(root, now: number, maxIdleMs = 86_400_000): number`
  - Finalising: `fs.renameSync` from `.part` to `uniqueName(dir, name)` (dir created if missing), the `.json` removed.

- [ ] **Step 1: Write the failing tests** (temp root):
  - A 70-byte upload with a forced 32-byte chunk (test-only `chunkSize` option) completes in 3 appends; the file content matches.
  - Resume: after 1 chunk, `uploadStatus` → offset 32; appending at offset 0 throws 409 with `offset: 32`.
  - Two uploads of `photo.jpg` into `joy/` finish as `photo.jpg` and `photo (2).jpg`.
  - Another user appending to the upload → 403.
  - Exceeding `size` → 413.
  - `cleanStale` with `now = mtime + 25h` removes the partial and returns 1.
- [ ] **Step 2:** Run `node --test tests/driveUpload.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Stream to the `.part` with an append write stream; never buffer the whole chunk.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** - "Drive: chunked, resumable uploads".

### Task 5: Drive API routes

**Files:**
- Create: `lib/drive.ts` (the glue: `driveRoot()`, `driveStatus()`, `driveUsers()` from config, `requireDrive(req)`: guard + homeOnly + enabled/connected, returns `{session, root, users}` or a response), and routes:
  - `app/api/drive/status/route.ts` GET → `{enabled, connected, lanUrl}` (guard only, so clients can show the right message)
  - `app/api/drive/list/route.ts` GET `scope,path,kind,sort,order` → `{entries, path, canWrite}`
  - `app/api/drive/search/route.ts` GET `q,scope,kind`
  - `app/api/drive/file/route.ts` GET `path,download` (Range via `parseRange`: 206 + `Content-Range`, 416, `Accept-Ranges: bytes`, `Content-Disposition` `inline`/`attachment` with RFC 5987 filename, `Content-Type` from `mimeOf`, streamed with `fs.createReadStream` → web stream)
  - `app/api/drive/thumb/route.ts` GET `path` (if `ffmpeg` is on PATH, a 320px JPEG for image/video cached in `data/drive-thumbs/<sha1(path+mtime)>.jpg`; otherwise 404 so clients fall back to an icon or, for images, the file itself)
  - `app/api/drive/folder/route.ts` POST `{path,name}`
  - `app/api/drive/entry/route.ts` PATCH `{path, name?, to?}` (rename or move; both ends checked with `canWrite`; move only within the same owner unless admin), DELETE `{path}` (recursive for folders)
  - `app/api/drive/upload/route.ts` POST `{dir,name,size}`
  - `app/api/drive/upload/[id]/route.ts` GET status, PUT `?offset=` body = raw bytes (`req.body` stream)
- Modify: `app/layout.tsx` (no change needed unless a periodic `cleanStale` hook is used; run `cleanStale` lazily on `startUpload` instead).
- Test: `tests/driveApi.test.mjs` for `lib/drive.ts` pure parts (`driveStatus` with missing / empty / populated root).

**Interfaces:**
- Consumes everything from Tasks 1-4. Every mutating route calls `invalidate()`/`upsert()` and `logAction`.
- Produces the HTTP contract the clients use (shapes above). Errors are `{error: string}` with 400/403/404/409/413/416/503.

- [ ] **Step 1:** Write `tests/driveApi.test.mjs`: `driveStatus()` with `DRIVE_ROOT` unset → `{enabled:false}`; pointing at a missing dir → `{enabled:true,connected:false}`; an empty dir → `connected:false`; a dir with `joy/` → `connected:true`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement `lib/drive.ts` and all routes.
- [ ] **Step 4:** Run `npm test` (all), `npx tsc --noEmit`, `npm run build` (no dev server running). Expected: all pass, build exit 0.
- [ ] **Step 5: Sandbox check.** Start the sandbox hub on a free port with `DRIVE_ROOT=<scratchpad>/drive-sandbox` (seed `admin/`, a user folder, `Movies/`, a symlink out). Signed in as admin (token via the sandbox notes, never printed) run curls:
  - upload a 70 MB file in 3 chunks, kill after chunk 1, resume;
  - `Range: bytes=0-99` → 206 with 100 bytes;
  - list mine/shared;
  - search;
  - rename, move and delete own vs another's (403 as a user);
  - `X-Real-IP: 127.0.0.1` with `NODE_ENV=production` → 403 `lanOnly`;
  - `path=joy/out/passwd` → 403.

  Expected: each matches.
- [ ] **Step 6: Commit** - "Drive: hub API".

### Task 6: Web Drive (Sleek screen, Nebula panel)

**Files:**
- Create: `components/drive/driveApi.ts` (fetch helpers + `uploadFile(file, dir, onProgress, signal)` chunked with resume via status GET), `components/drive/uploadQueue.ts` (pure queue: max 2 concurrent files, progress per file, retry a failed chunk 3 times with backoff), `components/drive/DriveBrowser.tsx` (shared UI used by both themes: My/Shared tabs, breadcrumb, search box with 250 ms debounce, kind filter chips, sort menu, grid/list toggle, upload button + drag-and-drop, new folder, per-item menu (open, download, rename, move, delete with confirm), upload tray), `components/drive/DriveViewer.tsx` (image, `<video controls>`, `<audio controls>`, PDF in `<iframe>`, text in `<pre>` (first 1 MB), other → details + Download), `components/drive/LanOnly.tsx` (the message + "Open on home Wi-Fi" link from `/api/net`).
- Modify: `components/sleek/nav.ts` (`{k:"drive"}`, title "Drive"), `components/sleek/SleekHome.tsx` (tile "Drive", "Files on the hub", `HardDrive` icon, shown when `/api/drive/status` `enabled`), `components/sleek/SleekApp.tsx` (`screen.k === "drive"`), `components/nebula/Dock.tsx` + `components/nebula/NebulaApp.tsx` (panel `"drive"`).
- Test: `tests/uploadQueue.test.mjs`.

**Interfaces:**
- Consumes the Task 5 HTTP contract and `/api/net`.
- Produces: `uploadQueue` `createQueue({concurrency, upload}): {add(files: File[], dir: string): void; cancel(id: string): void; subscribe(fn): () => void}`.

- [ ] **Step 1:** Write `tests/uploadQueue.test.mjs` with a fake `upload`: adding 5 files runs at most 2 at once; adding 2 more while running queues them; a file failing twice then succeeding ends `done`; failing 4 times ends `failed`; `cancel` aborts the signal and marks `cancelled`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement the queue, then the API helpers and components; wire both themes.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit`, `npm run build`. Expected: pass, exit 0.
- [ ] **Step 5: Browser check on the sandbox** (preview tools): open Drive, upload 3 files by picker and drag-and-drop, open an image, a PDF, an mp4 (seek works), a txt, an exe shows Download only; search and filter; a standard user sees Shared read-only (no rename/delete). Then set the `X-Real-IP` path off-LAN (production build with header) and see "Only available on the home Wi-Fi". Screenshot each.
- [ ] **Step 6: Commit** - "Drive: web screen for Sleek and Nebula".

### Task 7: Hub setup, docs and the localhost binding

**Files:**
- Modify: `CLAUDE.md` (sections: §5 data, §8 feature entry "Home Drive", §12 env vars `DRIVE_ROOT`, `HUB_LAN_URL`, `LAN_SUBNETS`; §13 hub runs `next start -H 127.0.0.1`), `README.md` (Drive section: plugging in the disk, mounting it with `fstab` by UUID, setting `DRIVE_ROOT`, ownership by the app's user).
- Hub (done at deploy time, after merge, by the operator steps in the PR description, never from an unmerged branch): the pm2 app's args become `start -- -H 127.0.0.1`; check first that nothing calls `:3000` from outside (`ss -tnp state established '( sport = :3000 )'` over a few minutes shows only 127.0.0.1 peers); `DRIVE_ROOT` set in `.env`; `ffmpeg` installed if the user wants video thumbnails (`sudo apt install ffmpeg`, needs the user).

- [ ] **Step 1:** Write the docs.
- [ ] **Step 2: Commit** - "Drive: docs and hub setup notes".

### Task 8: Android data layer (LAN routing + Drive API)

**Files:**
- Create: `data/Lan.kt` (`object Lan { fun pick(metaLanUrl: String?, probeOk: Boolean): String? }` + a suspending `probe(client, lanUrl, hubId): Boolean` with a 2 s timeout), `data/Drive.kt` (models `DriveEntry`, `DriveKind`, `kindOf(name, isDir)`, and `class DriveApi(http, baseUrl: () -> String?, token)` with `status()`, `list(scope, path, kind, sort, order)`, `search(q, scope, kind)`, `fileUrl(path, download)`, `thumbUrl(path)`, `folder`, `rename`, `move`, `delete`, `upload(uri, dir, onProgress)` chunked with resume).
- Modify: `data/HomeRepository.kt` (hold `lanBase: StateFlow<String?>`, re-probe on network change and when Drive opens).
- Test: `app/src/test/.../DriveTest.kt`, `LanTest.kt`.

All Android paths are under `experiences/android-app/app/src/main/java/com/chandrabindu/home/`.

**Interfaces:**
- Consumes the Task 5 HTTP contract and `lanUrl` from metadata.
- Produces `DriveApi` (above) and `repo.lanBase` for Tasks 9-10.

- [ ] **Step 1:** Write failing unit tests:
  - `kindOf("a.MKV",false) == VIDEO`;
  - `Lan.pick("http://192.168.68.68", true) == "http://192.168.68.68"` and `Lan.pick(x, false) == null`;
  - the chunk planner `DriveApi.plan(size = 70, chunk = 32, from = 32) == listOf(32L..63L, 64L..69L)`;
  - JSON parsing of a `list` response fixture.
- [ ] **Step 2:** Run `./gradlew testDebugUnitTest`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests. Expected: PASS.
- [ ] **Step 5: Commit** - "Android: Drive data layer and LAN routing".

### Task 9: Android phone Drive screen

**Files:**
- Create: `ui/sleek/SleekDrive.kt` (tabs, breadcrumb, search, filter, sort, grid/list, item menu, upload tray), `ui/sleek/DriveViewer.kt` (Media3 `PlayerView` for video/audio; `PdfRenderer` pages in a `LazyColumn` after downloading to cache; images with pinch zoom; text), `data/DriveUploadService.kt` (foreground service with a progress notification, `dataSync` type), Downloads via `DownloadManager` with the Bearer header.
- Modify: `build.gradle.kts` (`androidx.media3:media3-exoplayer`, `media3-ui`, current stable), `AndroidManifest.xml` (service + `FOREGROUND_SERVICE_DATA_SYNC`), `ui/sleek/SleekHome.kt` + `SleekApp.kt` (tile + screen), README.
- Uploads pick with `PickMultipleVisualMedia` + `OpenMultipleDocuments`.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Build `./gradlew assembleDebug testDebugUnitTest`. Expected: success.
- [ ] **Step 3: Emulator check** against the sandbox hub (emulator reaches the Mac as `10.0.2.2`; set `HUB_LAN_URL=http://10.0.2.2:<port>`, `LAN_SUBNETS` covering the emulator's address): upload 3 files, play a video with seek, open a PDF, download an exe, search, standard user read-only on Shared; off-LAN message when `LAN_SUBNETS` excludes it. Screenshots.
- [ ] **Step 4: Commit** - "Android: Drive screen with players and background uploads".

### Task 10: Android TV Drive

**Files:**
- Create: `ui/tv/TvDrive.kt` (rail item "Drive"; My/Shared switch; poster grid (thumb or kind icon), folders first; focus-friendly; search field opening the TV keyboard), `ui/tv/TvPlayer.kt` (full-screen Media3 with D-pad: centre play/pause, left/right seek 10 s, hold for 30 s, Back exits; resume position saved per path in `SharedPreferences` "drive-resume", offered as "Resume from 41:20 / Start over" when > 30 s and < 95 %), images full screen with left/right for next/previous in the folder, audio with the same controls.
- Modify: `ui/tv/TvApp.kt` (rail item + view), README TV section.
- Test: `ResumeTest.kt` for `Resume.shouldOffer(posMs, durMs)` (30 000 / 600 000 → true; 10 000 → false; 590 000 → false).

- [ ] **Step 1:** Write the failing `ResumeTest`, run it (FAIL), implement `Resume`, run (PASS).
- [ ] **Step 2:** Implement the TV screens.
- [ ] **Step 3: TV check:** the TV-layout debug switch on the emulator (`settings put global chandrabindu_tv 1`) with D-pad keys via `adb shell input keyevent`: browse, play an mp4, seek, back out, re-open → resume offered. Screenshots.
- [ ] **Step 4: Commit** - "Android TV: Drive with a remote-driven player and resume".

### Task 10a: Hub media listing, backdrops and cover art

**Files:**
- Modify: `lib/driveIndex.ts` (`searchEntries`: an empty query with a `kind` returns every entry of that kind in scope, newest first; `limit` up to 1000), `app/api/drive/search/route.ts` (pass `limit`, capped at 1000), `app/api/drive/thumb/route.ts` (`size=backdrop` → 1280 px wide, a video frame from about 10 % in, falling back to 1 s for short clips; audio files return their embedded cover art when they have one; the cache key includes the size).
- Test: `tests/driveIndex.test.mjs` (empty query + kind → all of that kind, newest first; empty query without kind → []).

- [ ] **Step 1:** Write the failing tests, run (FAIL), implement, run (PASS); `npm test`, `npx tsc --noEmit`.
- [ ] **Step 2: Commit** - "Drive: list by type, backdrops and cover art".

### Task 10b: Android TV Library and Theatre

**Files:**
- Replace the folder grid in `ui/tv/TvDrive.kt` with a mode switch (Library | Theatre) at the top; keep `TvPlayer.kt` (player, resume, remote keys) and `data/DrivePlayback.kt`.
- Create: `ui/tv/TvLibrary.kt` (lazy rows by type: Videos, Music, Photos, Documents, Other, from `search?q=&kind=<k>&scope=shared&limit=…`), `ui/tv/TvTheatre.kt` (backdrop hero from `thumb?size=backdrop` of the focused video with title and Play/Resume; rows "Continue watching" (resume prefs), "Recently added", then one per top-level folder), `ui/tv/TvAudio.kt` (cover art, play/pause, seek, next track), `ui/tv/TvDocument.kt` (PDF page by page via PdfRenderer, text scrolling; up/down), `data/MediaTitles.kt` (`cleanTitle("The.Movie.2019.1080p.mkv") == "The Movie (2019)"`, rows grouping, next-in-row).
- Player overlay: title, progress bar and times on any key, hidden after 4 s; at the end offer the next video in the row.
- Test: `MediaTitlesTest.kt` (clean titles, grouping by top folder, next-in-row, continue-watching order).

- [ ] **Step 1:** Failing `MediaTitlesTest`, implement, pass.
- [ ] **Step 2:** Implement the screens; `./gradlew assembleDebug testDebugUnitTest lintDebug`.
- [ ] **Step 3: Commit** - "Android TV: Library and Theatre modes".

### Task 11: iOS data layer

**Files:**
- Create: `Chandrabindu/Hub/Lan.swift` (`enum Lan { static func pick(lanUrl: String?, probeOk: Bool) -> URL? }`, `probe`), `Chandrabindu/Model/Drive.swift` (models, `kindOf`), `Chandrabindu/Hub/DriveClient.swift` (same calls as Android's `DriveApi`; uploads read a file URL in 32 MiB slices and PUT each with a background `URLSession` upload task from a temp slice file; resume from status).
- Modify: `State/` home store to hold `lanBase`, re-probed on `NWPathMonitor` change.
- Test: `ChandrabinduTests/DriveTests.swift` (kind table, chunk plan, list JSON decoding, `Lan.pick`), using `StubProtocol` for a 409 resume path.

- [ ] **Step 1:** Write the failing tests; run `experiences/ios-app/scripts/build-ios.sh --test` (FAIL).
- [ ] **Step 2:** Implement; run tests (PASS).
- [ ] **Step 3: Commit** - "iOS: Drive data layer and LAN routing".

### Task 12: iOS Drive screens

**Files:**
- Create: `Chandrabindu/UI/Drive/DriveScreen.swift`, `DriveViewer.swift` (AVKit `VideoPlayer` with the Bearer header via an `AVURLAsset` `AVURLAssetHTTPHeaderFieldsKey`; `PDFKit` view; images; `QuickLook` for text), `UploadTray.swift`. Uploads use `PhotosPicker` (multiple, loads originals as files) + `fileImporter` (multiple). Download saves through `fileExporter` / share sheet; photos and videos can also go to Photos.
- Modify: home tile + nav, README, CLAUDE.md §11d.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `build-ios.sh --test` passes; `--sim` run against the sandbox (simulator reaches the Mac directly; `HUB_LAN_URL` = Mac's LAN IP) checking the same list as Task 9. Screenshots.
- [ ] **Step 3: Commit** - "iOS: Drive screens".

### Task 13: macOS Drive

**Files:**
- Modify: `Sources/ChandrabinduBar/AppState.swift` (probe `lanUrl` like the others), the panel views (a "Drive" row, shown when enabled; off-LAN it shows the message), `FullAppWindow.swift` (`load(token:path:)` taking a start path; for Drive, the window loads `<lanUrl>/?screen=drive` with the token cookie set for the LAN host; `WKUIDelegate.runOpenPanelWith` for uploads with multiple selection; downloads already go through `WKDownloadDelegate`).
- Modify: `components/sleek/SleekApp.tsx` to accept `?screen=drive` on load (one line in `loadNav`).
- README, CLAUDE.md §11b.
- **Ruling:** macOS shows Drive in its full web app window (its existing pattern for anything heavier than the panel) instead of a separate native browser. The spec leaves "the macOS panel opening a Drive window" to the builder.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `scripts/build-app.sh` builds; `--snapshot` shows the Drive row; run against the sandbox and upload + play a video in the window.
- [ ] **Step 3: Commit** - "macOS: Drive in the full app window".

### Task 14: Ship

- [ ] **Step 1:** Full checks: `npm test`, `npx tsc --noEmit`, `npm run build`, Android `testDebugUnitTest assembleRelease`, iOS `--test`, mac build. Expected: all green.
- [ ] **Step 2:** Final whole-branch review (fresh reviewer), fix Critical/Important with a failing test first.
- [ ] **Step 3:** Push `feature/files-and-sharing` to github-personal, open the PR in Chrome (operator steps for the hub in the description: `DRIVE_ROOT`, the `-H 127.0.0.1` pm2 change, optional `ffmpeg`). The user merges; then deploy per CLAUDE.md, build the APK to Drive, and install iOS.
