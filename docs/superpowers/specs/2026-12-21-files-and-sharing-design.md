# Home Drive and Nearby Share: design

Two features for the hub and every client (web, macOS, Android phone and TV, iOS),
built in this order: **Home Drive** first, then **Nearby Share**.

## Intent

The hub will get a 1 TB external drive. The household wants to keep files there instead of
on their phones and laptops: upload from any app, open or download from any app, and
watch movies on the TV. Separately, they want a fast way to send files from one device in
the house straight to another, like AirDrop but working across every phone, laptop and
browser. Guests should be able to use it from a browser without an account.

Both features are about speed on the home Wi-Fi. They are only offered when the device
is on the same network as the hub, never over the public (Tailscale) address.

## Shared foundation: "home network only"

- **Hub side.** The hub works out whether a request came from the home network.
  - nginx sets `X-Real-IP $remote_addr`. Tailscale Serve proxies to `127.0.0.1:80`, so
    Tailscale requests arrive from `127.0.0.1`. LAN requests come from the hub's own LAN
    subnet (today `192.168.68.0/22`, read from `os.networkInterfaces()`).
  - A request is "home" only when `X-Real-IP` is in a LAN subnet of the hub (and not the
    Tailscale `100.64.0.0/10` range). In dev with no proxy, the socket address is used.
  - Every Drive and Share endpoint refuses anything else with **403 `{error:"lanOnly"}`**.
    This check is the real enforcement; the client checks below are for a friendly message.
  - An optional `.env` override, `LAN_SUBNETS`, for unusual networks.
  - **Next must only listen on `127.0.0.1`.** Today `next-server` listens on `*:3000`, so a
    client could skip nginx and send a fake `X-Real-IP`. The hub's pm2 start command gets
    `-H 127.0.0.1` (checked first that no client uses `:3000` directly), and the deploy
    notes in CLAUDE.md say so. Route handlers can't see the socket address, so in dev
    (`NODE_ENV !== "production"`) a request with no `X-Real-IP` counts as home.
- **The hub's home address.** `/api/metadata` gains `lanUrl`: `HUB_LAN_URL` from `.env` if
  set, otherwise `http://<the hub's LAN IPv4>` (the port nginx serves on).
- **Native apps** (macOS, Android, iOS) read `lanUrl` from metadata and probe
  `<lanUrl>/api/metadata` (2 s timeout; same `hubId`). If it answers, all Drive and Share
  traffic goes to `lanUrl` with the same Bearer token, whatever address the user typed.
  If it doesn't, both sections show **"Only available on the home Wi-Fi"**. They probe
  again on network change and when the section opens.
- **Web.** A page served from the public `https://` address can't call the plain-`http`
  LAN address (browsers block mixed content). So on the web, when the page's own origin
  is not home (`/api/net` answers `{home:false, lanUrl}`), both sections show the same
  message, plus an "Open on home Wi-Fi" link to `lanUrl` that keeps the path. The LAN
  address is a different site, so the user signs in there once (no session hand-off; my call).

## Part 1: Home Drive (the file library)

### Storage

- Root folder: `.env` `DRIVE_ROOT` (absolute path, e.g. the external disk's mount point).
  Unset means the feature is off and every client hides the section.
- Each user gets `DRIVE_ROOT/<username>/`, created on first upload. Usernames are already
  restricted to safe characters. The admin's folder is `admin/`.
- Files and folders copied straight onto the disk (e.g. by plugging it into a laptop) also
  show up. A top-level folder that isn't a user's appears in Shared Drive under "House",
  editable by admins only.
- If `DRIVE_ROOT` is missing or empty (the disk unplugged), the Drive says "The drive isn't
  connected" instead of showing an empty list, and uploads are refused.

### Who sees and does what

"Admin" below means any user whose role is `admin` (the reserved `admin` account and
anyone promoted to admin), matching `guard({admin:true})` elsewhere (my call).

- Only signed-in users (any role), and only from the home network.
- **My Drive**: the user's own folder, with full rights: upload, new folder, rename, move
  within their drive, delete.
- **Shared Drive**: every user's folder, grouped by owner, read-only (view and download).
- **The admin** sees the same two sections, but can rename, move and delete anywhere.
- The hub enforces it all. Paths are resolved and checked to stay inside `DRIVE_ROOT`
  (no `..`, symlinks out of the root refused), and writes are checked against the owner.

### Hub API (all `guard()` + home-only)

- `GET /api/drive/list?scope=mine|shared&path=&q=&type=&sort=&order=`: entries with name,
  path, owner, size, mtime, kind.
- `GET /api/drive/search?q=&scope=&type=`: from the in-memory index.
- `GET /api/drive/file?path=`: streams the file with **HTTP Range** support (seeking in
  video and audio), the right `Content-Type`, `inline` or `attachment` (`?download=1`).
- `GET /api/drive/thumb?path=`: small JPEG thumbnails for images (and a video frame if
  `ffmpeg` is on the hub; otherwise a type icon). Cached under `data/drive-thumbs/`.
- **Chunked upload** (no size limit, resumable, each request under nginx's 100 MB limit):
  - `POST /api/drive/upload` `{name, size, path}` gives `{uploadId, chunkSize: 32 MB}`.
  - `PUT /api/drive/upload/<id>?offset=` sends one chunk.
  - `GET` on the same address returns the bytes received so far, so a dropped upload
    resumes.
  - The final chunk moves the file into place (it never overwrites: a clash becomes
    `name (2).ext`).
  - Partial uploads live in `DRIVE_ROOT/.uploads/` and are dropped after 24 h idle.
- `POST /api/drive/folder`, `PATCH /api/drive/entry` (rename or move), `DELETE /api/drive/entry`.
- Actions are logged to the app's `logs/` (`DRIVE_UPLOAD`, `DRIVE_DELETE`, ...).

### Search, filter, sort

- The hub keeps an in-memory index of every entry (name, path, owner, size, mtime, kind),
  built by walking `DRIVE_ROOT` at start, updated on every change made through the API,
  and re-walked every 10 minutes and when the Drive is opened after a gap, to catch files
  copied straight onto the disk.
- Search matches every word of the query against the name and path, case- and
  accent-insensitive, ranked with name matches first.
- Filter by kind (folders, images, videos, audio, documents, other). Sort by name,
  date, size or type, ascending or descending.

### Viewing (per client, native)

- **Viewable in the app:** images (jpg, png, gif, webp, heic where the platform decodes it),
  video (mp4, mov, m4v, webm, and mkv where the player supports it), audio (mp3, m4a, aac,
  wav, flac, ogg), PDF, and plain text (txt, md, csv, json, log).
- **Everything else** gets details plus Download only.
- **Every file** can be downloaded.
- Web: `<img>`, `<video>`, `<audio>`, the browser's PDF viewer in an iframe, `<pre>` for text.
- iOS / macOS: AVKit player, PDFKit, the Quick Look preview for images and text. Download
  saves to Files (or Downloads on Mac).
- Android phone: Media3 / ExoPlayer for video and audio, `PdfRenderer` for PDF, an image
  viewer. Download goes to the system Downloads folder.
- **Android TV (a main use case):** a "Drive" item in the rail, read and watch only (no
  upload, rename, move or delete). No folder browsing; two modes chosen at the top:
  - **Library:** rows by type (Videos, Music, Photos, Documents, Other) across the whole
    house drive, newest first, each row scrolling sideways.
  - **Theatre:** videos only, streaming-app style. A large backdrop (a frame from the
    focused video) with its title and Play or Resume fills the top and changes as focus
    moves. Rows below: "Continue watching" (from the TV's resume positions), "Recently
    added", then one row per top-level folder (each person's uploads, house folders such
    as Movies). Titles are cleaned from file names ("The.Movie.2019.1080p.mkv" shows as
    "The Movie (2019)").
  - Opening: video plays full screen with an overlay (title, progress bar and times) that
    appears on a key press and fades after a few seconds; left/right seek 10 s, hold for
    30 s; centre play/pause; resume per file kept on the TV; at the end the next video in
    the same row is offered. Photos full screen, left/right through the row. Music on a
    player screen with cover art (embedded art if the file has it), play/pause, seek, next
    track. Documents in a page viewer (PDF page by page, text scrolling), up/down to move.
  - Subtitles: files next to the video with the same name (`Movie.srt`, `.vtt`, `.ass`,
    `.ssa`, optionally `Movie.en.srt` for a language) plus tracks embedded in mkv/mp4.
    Up in the player (or the overlay's "Subtitles" button) picks Off or a track; the
    choice is remembered for the next video. Subtitle files are hidden from the Library
    rows. UTF-8 files are recommended (older encodings may show garbled letters).
  - Posters and backdrops are frames from the videos themselves (the user's choice: no
    online film database, nothing leaves the house). They need ffmpeg on the hub; without
    it a card shows a coloured tile with the title. The look is the house's own, in the
    style of a streaming app, not a copy of any real service.
  - Search with the on-screen keyboard or voice where the TV offers it.
- Video formats a client can't play still offer Download, with a line that says so.

### Uploading (per client)

- Multiple files at once from the photo library or the file system (web: picker plus drag
  and drop; iOS: PhotosPicker plus document picker, originals kept; Android: the system
  photo picker plus document picker; Mac: open panel plus drag and drop).
- An upload list with per-file progress that keeps going while you browse. Android and
  iOS keep uploading in the background where the platform allows (Android foreground
  service; iOS background `URLSession` upload of each chunk).

## Part 2: Nearby Share (device to device)

### Who and where

- Signed-in users (name from the account) in every app, and guests on the web at
  **`/share`** (no sign-in; they type a name, remembered in the browser).
- Home network only, as above, for guests as well.

### How it works for the user

1. Open Nearby Share and pick **Send** or **Receive**.
2. Receivers appear live on every sender's screen, with name and device type.
3. A sender taps a receiver. The receiver sees "<name> wants to send you files" with
   Accept or Decline.
4. Once accepted, the connection stays open. The sender picks files, photos, videos, audio
   or documents (several at once) and **can keep adding more while earlier files are still
   going**. Each file shows progress and speed on both sides.
5. Either side can close the connection. Closing mid-file cancels the files that hadn't
   finished; finished files are kept.

### Transport: native WebRTC in each app (the user's choice)

- Files go **directly between the two devices** over WebRTC data channels. The hub only
  introduces them (signalling) and never sees the file bytes.
- **Signalling on the hub:** a small in-memory presence and message service.
  - `POST /api/share/hello` `{name, role: send|receive}` gives `{peerId, peerToken}`.
  - `GET /api/share/events` (SSE) carries the live receiver list, requests, and SDP and ICE
    messages for this peer.
  - `POST /api/share/signal` `{to, type, data}` relays a message to another peer.
  - Peers drop out 30 s after their stream closes.
  - Signed-in users are named from their session; guest names are marked "(guest)" and
    can't impersonate an account name.
- **ICE:** host candidates only (both ends on the same LAN), no STUN or TURN servers, so
  nothing leaves the house. Browsers hide their LAN IP behind `.local` names that native
  WebRTC often can't resolve, so the hub adds a host candidate with each peer's real LAN
  address (from `X-Real-IP`) when it relays an offer or answer (my call; still signalling
  only, no file bytes).
- **Protocol on the data channel:** an ordered, reliable channel for control messages
  (file offer `{id, name, size, mime}`, accept, done, cancel, close) and one channel per
  file for the bytes, in 64 KB messages with `bufferedAmount` back-pressure, so several
  files flow in parallel and new ones can be added any time.
- **Receiving:** written straight to disk as it arrives, never held whole in memory.
  - On the web: the LAN address is plain `http`, which browsers don't treat as secure, so
    streaming straight to disk (File System Access API) isn't available. Browser receivers
    keep each file in memory and save it when done; the receiver is warned before files
    over 2 GB, which may fail on a phone browser (my call; the apps have no such limit).
  - In the apps: written to a temp file, then offered to save (iOS: Files or, for photos
    and videos, the Photos library; Android: Downloads or MediaStore; Mac: Downloads).
- **Libraries:** the browser's built-in WebRTC; Android `io.getstream:stream-webrtc-android`;
  iOS and macOS the prebuilt WebRTC framework as a Swift package (e.g. `stasel/WebRTC`).
  **This is the iOS app's first third-party package**, a known change to its "no
  third-party packages" rule, accepted for this feature.
- **Fallback:** if no direct connection forms within 10 s, the two peers relay through the
  hub (`/api/share/relay`, streamed, never stored) and the UI says "Sending through the
  hub (slower)".
- **Background:** native apps keep the transfer alive briefly in the background where the
  platform allows (Android foreground service; iOS a background task, roughly 30 s).
  Long transfers still need the app open on iPhone; the screen says so.
- Not on the TV.

## Goals, non-goals, anti-goals

- **Goals:** everything above, consistent across web, macOS, Android (phone + TV for
  Drive) and iOS, in the Sleek look. Plus a Nebula dock panel for both on the web, per
  the repo rule that new Sleek features need a Nebula surface.
- **Non-goals:** sync clients, sharing links to people outside the house, versioning,
  trash or undo (deletes are final, with a confirm), per-file permissions beyond
  owner + admin, transcoding videos, Drive over the public address, Nearby Share on the TV.
- **Anti-goals:**
  - Drive files reachable from outside the home network, or by anyone not signed in.
  - Any path escaping `DRIVE_ROOT`.
  - Shared file bytes passing through the hub when a direct link works.
  - A guest posing as a household member.

## Constraints

- No database; the index is in memory. Chunk and partial-upload state live on disk
  under `DRIVE_ROOT/.uploads/`.
- nginx's `client_max_body_size 100m` stays as is (chunks are 32 MB).
- `proxy_buffering off` is already set for streaming. Range requests must pass through.
- The hub is on a USB Wi-Fi adapter; Drive speed is bounded by it. A wired link is the
  user's upgrade, not part of this work.
- Repo rules: no secrets in git; route files export only handlers; destructive tests on
  the sandbox, never the house; every new hub feature lists its `.env` keys in CLAUDE.md
  and the env table.

## Approaches considered

- **Uploads:** raise nginx's limit vs **chunked, resumable uploads (chosen)**. Chunked has
  no size cap, survives Wi-Fi drops, and needs no hub config change.
- **Sharing transport:**
  - One shared web sharing screen opened inside each app. One codebase, but it pauses in
    the background, needs a bridge to save files, and the iPhone picker re-encodes photos.
  - **Native WebRTC per app (chosen by the user).** Original photos, direct disk writes,
    native screens, and the most background time each platform allows, at the cost of
    writing it four times and adding a WebRTC package to iOS and macOS.
  - Relay through the hub: simplest, but slowest on the hub's USB Wi-Fi. Kept only as the
    fallback.

## Left to the builder

- Screen layouts in each app (follow Sleek, and the Android TV rail pattern for the TV).
- Exact thumbnail sizes, the chunk-size tuning, index details, and the WebRTC library
  versions.
- Where the sections sit: a home tile and nav entry in Sleek, a dock panel in Nebula, the
  macOS panel opening a Drive window, the Android TV rail.
- Tests: hub logic (path guard, home-network check, chunked upload assembly and resume,
  search ranking, permissions) with node tests; per-platform unit tests for the transfer
  protocol framing; end-to-end on the sandbox hub with two browsers for Share.
