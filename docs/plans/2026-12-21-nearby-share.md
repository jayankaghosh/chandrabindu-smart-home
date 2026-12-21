# Nearby Share Implementation Plan

**Goal:** Send files directly between devices in the house over WebRTC, from the web (Sleek, Nebula, guest page `/share`), the Android phone app, the iOS app and the macOS app, with the hub doing only signalling (and a slow relay as a fallback), home network only, independent of the Drive.

**Architecture:** The hub gets pure, tested libs (`lib/shareNames.ts`, `lib/shareSdp.ts`, `lib/sharePresence.ts`, `lib/shareRelay.ts`) behind thin routes under `app/api/share/`, all behind the existing `homeOnly()` guard. Each client implements the same peer protocol from the contract below: web in `components/share/`, Android and iOS natively on their WebRTC packages, macOS by opening `<lanUrl>/share` in its existing web window. Task 1 lands first; Tasks 2 to 5 then run in parallel in separate worktrees, each built only against the contract in Global Constraints.

**Tech Stack:** Next 14 route handlers + SSE, node:test; React/Tailwind/framer + browser `RTCPeerConnection`; Kotlin/Compose + OkHttp/okhttp-sse + `io.getstream:stream-webrtc-android:1.3.10`; SwiftUI + `stasel/WebRTC` 159.0.0 (Swift package); AppKit + `WKWebView`.

**Spec:** `docs/specs/2026-12-21-nearby-share-design.md` (and the "Shared foundation: home network only" section of `docs/specs/2026-12-21-files-and-sharing-design.md`, already built).

## Global Constraints

Every client must match these byte for byte.

**General**
- Every `/api/share/*` route calls `homeOnly(req)` first (403 `{error:"lanOnly", lanUrl}`). No route needs a session; a session, when present, names the peer. Nothing checks `DRIVE_ROOT` or `/api/drive/status`.
- All state is in memory in one Next process (a `globalThis.__share` singleton). Nothing is written to disk on the hub. File names are never logged.
- Native clients send every share request to their probed LAN base (iOS `HomeStore.lanBase`, Android `repo.lanBase`), never to the typed address. LAN base nil means the screen shows the off-LAN copy.
- ICE: `iceServers: []` (no STUN, no TURN) on every client.
- Lib files imported by tests use explicit `.ts` extensions on relative runtime imports (tests run `node --test tests/*.test.mjs` on Node 24 type stripping).

**Hub API**
- `POST /api/share/hello` body `{role: "send"|"receive", name?: string, device?: "phone"|"tablet"|"computer"}` → 200 `{peerId: string, peerToken: string, name: string, guest: boolean}`.
  - Signed in (`getSession()`): `name` = session username, body `name` ignored, `guest:false`.
  - Guest: `name` = `cleanGuestName(body.name) + " (guest)"`, `guest:true`.
  - Errors: 400 `{error:"badRole"}`, 400 `{error:"badName"}`, 409 `{error:"nameTaken"}`, 429 `{error:"busy"}` (more than 64 live peers in total, or more than 8 from one IP).
  - `device` defaults to `"computer"` when missing or unknown.
  - `peerId`: 16 chars base64url from `crypto.randomBytes(12)`. `peerToken`: 32 chars base64url from `crypto.randomBytes(24)`, compared with `timingSafeEqual`.
- `GET /api/share/events?peerId=&peerToken=` → `text/event-stream` (headers as `app/api/events/route.ts`, incl. `x-accel-buffering: no`). 401 `{error:"badPeer"}` on an unknown peer or wrong token. A second stream for the same peer closes the first. Comment line `: ka` every 20 s. Events:
  - `event: peers` data `{"peers":[{peerId,name,device,guest}]}`: every receiver except yourself, sorted by name, then peerId. Sent on connect and whenever the receiver set changes.
  - `event: signal` data `{"from": peerId, "type": SignalType, "data": object}`.
  - `event: gone` data `{"peerId": string}`: a peer was removed (broadcast to all).
- `POST /api/share/signal` body `{peerId, peerToken, to, type, data?}` → 200 `{ok:true}`. Errors: 401 `badPeer`, 404 `{error:"gone"}` (unknown `to`), 400 `{error:"badSignal"}` (unknown type, or `JSON.stringify(data)` over 65536 bytes), 403 `{error:"notReceiver"}`, 403 `{error:"notPaired"}`, 409 `{error:"busy"}`.
- `POST /api/share/bye` body `{peerId, peerToken}` → 200 `{ok:true}`; removes the peer now (same effects as expiry).
- Signal types and rules:
  - `request`: sender (role send) → receiver (role receive) only, else 403 `notReceiver`. 409 `busy` when the receiver is already paired. The hub replaces `data` with the sender's `{name, device, guest}`. Pending until answered; at 60 s the hub sends the sender `signal {from: receiver, type:"decline", data:{reason:"timeout"}}` and the receiver `signal {from: sender, type:"bye", data:{}}`.
  - `accept` / `decline`: receiver → a sender with a pending request only (else 403 `notPaired`). `accept` pairs them; the hub then sends every other pending sender of that receiver `decline` with `data:{reason:"busy"}` and the receiver a `bye` from each of them. A client-sent `decline` carries `data:{reason:"declined"}`.
  - `offer`, `answer` (data `{sdp}`), `ice` (data `{candidate, sdpMid, sdpMLineIndex}`), `relay` (data `{}`), `ctl` (data = a control message below): between a paired sender and receiver only, else 403 `notPaired`.
  - `bye` (data `{}`): paired or pending; clears the pairing or the request.
- LAN candidate injection: when relaying `offer`/`answer`/`ice`, if the request's `X-Real-IP` is an IPv4 home address, every candidate whose address ends in `.local` (case-insensitive) gets a copy with that IP as its address (same foundation, component, transport, priority, port and the rest), placed right after the original. For `ice`, the hub sends the original signal then a second `ice` signal with the copy. Other candidates are untouched. No header (dev) means no injection.
- Peer lifetime: removed 30 s after its events stream closes (a reconnect inside 30 s keeps it), or 30 s after hello if no stream ever opened, or on `bye`. Removal sends `gone`, clears its pairing and pending requests (the partner also gets `gone`), drops its relay pieces, and sends `peers` if it was a receiver. A sweep runs every 5 s (`setInterval(...).unref()`).
- Relay (only after the pair exchanged a `relay` signal; else 403 `notPaired`):
  - `PUT /api/share/relay?peerId=&peerToken=&to=&file=&seq=` body = raw bytes, 1 to 1048576 bytes (else 413 `{error:"tooBig"}`). `seq` starts at 0 per file. 200 `{ok:true}`; 409 `{error:"seq", expected: n}` when `seq` is not the next one; waits up to 25 s for room when 8 pieces of that file are queued, then 429 `{error:"full"}`; 503 `{error:"busy"}` when all queued pieces on the hub total more than 256 MiB.
  - `GET /api/share/relay?peerId=&peerToken=&from=&file=&seq=` → 200 `application/octet-stream` (the piece); waits up to 25 s, then 204; 410 `{error:"gone"}` after the file was cancelled or the pair closed. Asking for `seq` frees every piece below it (so a lost response can be retried).
  - Relaying a `ctl` `{t:"cancel", id}` or `{t:"close"}` frees that file's (or the pair's) pieces.

**Peer protocol (identical on every client)**
- The sender is always the offerer. After `accept` it creates the RTCPeerConnection, the control channel `ctl` (ordered, reliable), then the offer. The receiver answers. Trickle ICE through `ice` signals.
- Control messages are JSON text on `ctl` (or `signal type:"ctl"` in relay mode), at most 4096 bytes:
  - `{"t":"offer","id","name","size","mime"}` sender → receiver. `id`: 12 chars `[A-Za-z0-9]`. `name`: at most 255 chars. `size`: integer bytes. `mime`: the picked file's type or `application/octet-stream`.
  - `{"t":"accept","id"}` receiver → sender: ready for bytes (the receiver opened its temp file). Native receivers and browser receivers for files up to 2 GiB send it at once.
  - `{"t":"done","id"}` sender → receiver after the last byte was queued.
  - `{"t":"received","id"}` receiver → sender once exactly `size` bytes arrived and the file is saved.
  - `{"t":"cancel","id"}` either side. `{"t":"close"}` either side, then `signal bye`, then close the connection.
  - Unknown `t` is ignored. More bytes than `size`, or `done` with fewer, fails the file and sends `cancel`.
- Bytes: after `accept`, the sender opens a data channel labelled `f:<id>` (ordered, reliable) and sends binary messages of exactly 65536 bytes (the last one shorter), then `done` on `ctl`, then closes `f:<id>`. Back-pressure: stop sending while `bufferedAmount > 4194304`; set `bufferedAmountLowThreshold = 1048576` and resume on the low event. At most 3 files in flight per connection; the rest queue in the order added. Files can be added any time while connected.
- Relay fallback: if `ctl` is not open 10 s after the sender gets `accept`, the sender closes the RTCPeerConnection and sends `signal relay`; both sides switch to relay mode (control messages as `signal type:"ctl"`, bytes as relay pieces of 1048576 bytes, one PUT at a time per file in seq order, the receiver GETting seq 0, 1, 2 ...). There is no switch back.
- Receiver file names: replace `/ \ :` and control characters with `_`, strip leading dots and spaces, cut to 200 characters keeping the extension, empty becomes `file`; on a clash `name (2).ext`, `name (3).ext`.
- Speed: bytes over the last 2 s, shown with the platform's existing Drive byte formatter plus `/s`.
- Browser receiver memory: pieces kept as `ArrayBuffer`s, joined into a `Blob` on `done`, saved with an `<a download>` click on an object URL, URL revoked after 10 s. Files over 2147483648 bytes show the large-file warning first; "Skip" sends `cancel`.
- Device type: web `matchMedia("(pointer: coarse)")` and `Math.min(screen.width, screen.height) < 600` → `phone`, coarse otherwise → `tablet`, else `computer`; Android `smallestScreenWidthDp >= 600` → `tablet` else `phone`; iOS idiom pad → `tablet` else `phone`; Mac (web window) → `computer` by the same web rule.

**Copy (exact, every client)**
- Tile/section title `Nearby Share`, subtitle `Send files to a device`.
- Mode buttons `Send`, `Receive`. Receiver idle: `Waiting for someone to send` and under it `Visible as <name>`.
- Sender with no receivers: `Looking for devices. Ask the other person to open Nearby Share and tap Receive.`
- Request prompt: `<name> wants to send you files`, buttons `Accept`, `Decline`.
- Sender waiting: `Waiting for <name> to accept`. Then by reason: `<name> declined`, `<name> is receiving from someone else`, `<name> didn't answer`.
- Connected: header `Connected to <name>`, buttons `Add files`, `Close connection`.
- Relay mode banner: `Sending through the hub (slower)`.
- Partner ended: `<name> closed the connection`; partner removed: `<name> left`.
- File rows: `Waiting`, `<pct>% · <speed>`, `Done`, `Cancelled`, `Failed`. Native receiver done rows add `Saved to Downloads` (Android), `Save to Files` / `Save to Photos` buttons (iOS).
- Off LAN: `Only available on the home Wi-Fi`; web adds the link `Open on home Wi-Fi` to `<lanUrl>/share`.
- Guest name: label `Your name`, button `Continue`; errors `That name belongs to someone in the house. Pick another.` (409 nameTaken) and `Use 1 to 24 letters, numbers or spaces.` (400 badName).
- Hub full (429 busy on hello): `Too many devices are using Nearby Share right now.`
- Browser large file: `This file is over 2 GB. A phone browser may not be able to save it.`, buttons `Receive anyway`, `Skip`.
- iOS while connected: `Keep Nearby Share open until the files finish. iPhone pauses it in the background.`; files cut off by the background limit: `iPhone stopped the transfer in the background`.

**Guest names**
- `cleanGuestName`: NFKC, drop control characters, collapse whitespace, trim, drop one trailing `(guest)` (any case), then require 1 to 24 characters, each a letter (with its combining marks), digit, space, `.`, `'` or `-` (`/^[\p{L}\p{M}\p{N} .'-]{1,24}$/u`), else `badName`.
- Taken when `foldName(name)` equals `foldName(u)` for any account username (`SUPERADMIN_USERNAME` plus `listUsers()`). `foldName`: map look-alikes (Cyrillic а е о р с у х і ј ѕ һ ԁ to a e o p c y x i j s h d; Greek α ο ρ τ ι κ υ ν to a o p t i k u v), NFKD, drop combining marks, lowercase, keep only `[a-z0-9]`.

## Review Focus

1. Two senders tap the same receiver within a second: the receiver gets both prompts; accepting one sends the other `<name> is receiving from someone else` and clears its prompt; a third request while paired gets 409 busy. (Task 1 test `two senders, one receiver`.)
2. The receiver leaves mid-transfer (tab closed, app killed, Wi-Fi drops): the sender shows `<name> left` within 35 s at most (sooner from the channel closing), unfinished files `Failed`, finished files kept; the receiver deletes its partial temp files. (Task 1 test `expiry sends gone`; each client's `partial file is discarded` test.)
3. A very large file (a 20 GB video): sender memory stays flat because `bufferedAmount` never exceeds about 4 MiB plus one message, native receivers write to disk as bytes arrive, a browser receiver gets the 2 GB warning first; a size mismatch fails the file instead of saving a truncated one. (Each client's back-pressure and size-check tests; Task 2 `large file warning` test.)
4. A guest calling themselves `Joy`, `JOY`, `jöy`, `J.o.y`, `Jоy` (Cyrillic о) or `joy (guest)` while `joy` is an account: 409 `nameTaken`; a guest's name always reaches other screens as `<name> (guest)` because the hub, not the client, fills the request's name. (Task 1 tests `guest names` and `request data comes from the hub`.)
5. A device away from home (Tailscale, mobile data) or on a guest VLAN outside the LAN subnets: every share route answers 403 `lanOnly`, native screens show the off-LAN copy, the web shows the link. (Task 1 test `every share route is home only`.)
6. The iPhone goes to the background mid-transfer: transfers continue for the background task's time, then unfinished files fail with `iPhone stopped the transfer in the background` and the partner gets `close`, instead of hanging until the 30 s expiry. (Task 4 test `background expiry closes the session`.)

---

### Task 1: Hub signalling, relay and docs

**Files:**
- Create: `lib/shareNames.ts`, `lib/shareSdp.ts`, `lib/sharePresence.ts`, `lib/shareRelay.ts`, `lib/shareApi.ts`
- Create: `app/api/share/hello/route.ts`, `app/api/share/events/route.ts`, `app/api/share/signal/route.ts`, `app/api/share/bye/route.ts`, `app/api/share/relay/route.ts`
- Modify: `CLAUDE.md` (§8 new "Nearby Share" entry after Home Drive, §13 nginx note), `README.md` (new "Nearby Share" section after "Home Drive")
- Test: `tests/shareNames.test.mjs`, `tests/shareSdp.test.mjs`, `tests/sharePresence.test.mjs`, `tests/shareRelay.test.mjs`, `tests/shareRoutes.test.mjs`

**Interfaces:**
- Consumes: `homeOnly(req)`, `isHomeAddress`, `lanSubnets` (`lib/lanGuard.ts`, `lib/lanNet.ts`); `getSession()` (`lib/auth.ts`); `SUPERADMIN_USERNAME`, `listUsers()` (`lib/config.ts`).
- Produces (`lib/shareNames.ts`, pure): `cleanGuestName(raw: unknown): string | null`, `foldName(s: string): string`, `guestNameTaken(name: string, accounts: string[]): boolean`.
- Produces (`lib/shareSdp.ts`, pure): `injectLanCandidates(sdp: string, ip: string): string`, `lanCandidateCopy(candidate: string, ip: string): string | null` (null when not `.local`).
- Produces (`lib/sharePresence.ts`):
  - `type ShareRole = "send" | "receive"`, `type ShareDevice = "phone" | "tablet" | "computer"`, `type PeerInfo = { peerId: string; name: string; device: ShareDevice; guest: boolean }`, `type ShareEvent = { event: "peers" | "signal" | "gone"; data: unknown }`, `type SignalResult = { ok: true } | { error: "gone" | "badSignal" | "notReceiver" | "notPaired" | "busy"; status: number }`.
  - `class SharePresence { constructor(opts?: { now?: () => number }); hello(p: { role: ShareRole; name: string; device: ShareDevice; guest: boolean; ip: string | null }): { peerId: string; peerToken: string } | { error: "busy" }; auth(peerId: string, peerToken: string): PeerInfo | null; attach(peerId: string, send: (e: ShareEvent) => void): () => void; detach(peerId: string): void; signal(from: string, m: { to: string; type: string; data?: unknown }, ip: string | null): SignalResult; bye(peerId: string): void; sweep(): void; pairOf(peerId: string): { sender: string; receiver: string; relay: boolean } | null }`
  - `sharePresence(): SharePresence` (the `globalThis` singleton, starts the 5 s sweep).
- Produces (`lib/shareRelay.ts`): `class ShareRelay { constructor(opts?: { maxPerFile?: number; maxTotal?: number; waitMs?: number }); put(pair: string, file: string, seq: number, bytes: Uint8Array): Promise<{ ok: true } | { error: "seq"; expected: number } | { error: "full" } | { error: "busy" } | { error: "gone" }>; get(pair: string, file: string, seq: number): Promise<Uint8Array | null | "gone">; drop(pair: string, file?: string): void }`, `shareRelay(): ShareRelay` singleton. `pair` = `${senderId}>${receiverId}`. `SharePresence` calls `shareRelay().drop(...)` on cancel, close, bye and removal.
- Produces (`lib/shareApi.ts`): `peerFrom(req: Request, body?: { peerId?: string; peerToken?: string }): PeerInfo | NextResponse` (401 badPeer) and `realIp(req: Request): string | null` (the `x-real-ip` header if it is a home IPv4, else null). Route files export only handlers.
- Produces for Tasks 2 to 5: the HTTP contract in Global Constraints.

- [ ] **Step 1: Write the failing tests**
  - `tests/shareNames.test.mjs` `guest names`: `cleanGuestName("  Ria  ") === "Ria"`; `cleanGuestName("Ria (Guest)") === "Ria"`; `cleanGuestName("")`, `cleanGuestName("a".repeat(25))`, `cleanGuestName("<b>")`, `cleanGuestName(42)` are `null`; `cleanGuestName("অনু") === "অনু"`. With accounts `["admin","joy"]`, `guestNameTaken` is true for `"Joy"`, `"JOY"`, `"jöy"`, `"J.o.y"`, `"Jоy"`, `"Admin"`, and false for `"Joyce"`, `"Ria"`.
  - `tests/shareSdp.test.mjs`: an SDP with `a=candidate:1 1 udp 2122260223 5f1c-uuid.local 54400 typ host generation 0` and one `192.168.68.20` candidate → output has the `.local` line, directly followed by the same line with `192.168.68.40` in place of the name, and the `192.168.68.20` line unchanged and not duplicated; line endings stay `\r\n`. `lanCandidateCopy("candidate:1 1 udp 2122260223 abc.local 54400 typ host", "192.168.68.40") === "candidate:1 1 udp 2122260223 192.168.68.40 54400 typ host"`; a non-`.local` candidate returns `null`.
  - `tests/sharePresence.test.mjs` with a fake clock and a recording `send`:
    - `hello and peers`: a receiver attached, then a second receiver says hello and attaches → the first gets `peers` listing only the second; a sender's attach gets `peers` with both, sorted by name.
    - `two senders, one receiver`: senders A and B `request` receiver R → R gets two `signal request` with hub-filled `{name, device, guest}` (`request data comes from the hub`: a client `data:{name:"admin"}` is ignored); R `accept`s A → B gets `decline {reason:"busy"}`, R gets `bye` from B; a new `request` from B → `{error:"busy", status:409}`.
    - `rules`: `request` to a sender → 403 `notReceiver`; `offer` between unpaired peers → 403 `notPaired`; `accept` with no pending request → 403 `notPaired`; type `"x"` → 400 `badSignal`; data of 70000 chars → 400 `badSignal`; unknown `to` → 404 `gone`.
    - `request timeout`: advance 60 s, `sweep()` → sender gets `decline {reason:"timeout"}`, receiver gets `bye`.
    - `expiry sends gone`: paired A and R; detach R, advance 29 s, sweep → R still there; advance 2 s more, sweep → everyone gets `gone {peerId:R}`, `pairOf(A) === null`, `auth(R, token) === null`. A hello never attached is gone after 30 s.
    - `injection`: a paired `offer` with a `.local` candidate and ip `192.168.68.40` reaches the partner with the injected line; an `ice` with a `.local` candidate arrives as two `signal ice` events; ip `null` leaves both untouched.
    - `limits`: the 65th hello → `{error:"busy"}`; the 9th hello from one ip → `{error:"busy"}`.
    - `auth`: a wrong token of the right length → `null`.
  - `tests/shareRelay.test.mjs` (small `waitMs`): seq 0 put then get 0 returns the same bytes; put seq 2 when 1 is expected → `{error:"seq", expected:1}`; with `maxPerFile: 2`, a third put waits and resolves `{error:"full"}` after `waitMs`, but resolves `{ok:true}` if a get of seq 1 frees seq 0 first; get on an empty file resolves `null` after `waitMs`; after `drop(pair, file)` get resolves `"gone"` and put resolves `{error:"gone"}`; exceeding `maxTotal` → `{error:"busy"}`.
  - `tests/shareRoutes.test.mjs` `every share route is home only`: for each `app/api/share/*/route.ts`, every exported handler's source calls `homeOnly(req)` before anything else (read the file text, check each `export async function` body starts with the `homeOnly` line); and no file under `app/api/share/` or `lib/share*.ts` mentions `DRIVE_ROOT` or `drive`.
- [ ] **Step 2:** Run `node --test tests/share*.test.mjs`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement the four libs** (`shareNames.ts`, `shareSdp.ts`, `shareRelay.ts`, `sharePresence.ts`) to the signatures above and the rules in Global Constraints. Presence keeps `peers: Map<peerId, {info, role, token, ip, send?, closedAt?, helloAt}>`, `pending: Map<receiverId, Map<senderId, sentAt>>`, `pairs: Map<peerId, pair>` (both ends point at the same pair object). Relay waiters are promise resolvers with `setTimeout`, cleared on resolve.
- [ ] **Step 4:** Run `node --test tests/share*.test.mjs`. Expected: PASS (except `shareRoutes`).
- [ ] **Step 5: Implement `lib/shareApi.ts` and the five routes.** Each handler: `homeOnly(req)` first, `export const dynamic = "force-dynamic"`. `hello` reads `getSession()`, cleans and checks the guest name against `[SUPERADMIN_USERNAME, ...listUsers().map(u => u.username)]`. `events` builds a `ReadableStream` that writes `event: <name>\ndata: <json>\n\n`, attaches to presence, writes `: ka\n\n` every 20 s, and detaches on `req.signal` abort; `export const maxDuration = 3600`. `relay` reads `await req.arrayBuffer()` only after checking `content-length` is 1 to 1048576 (413 otherwise) and the pair is in relay mode.
- [ ] **Step 6:** Run `node --test tests/*.test.mjs`, `npx tsc --noEmit`, `npm run build` (no dev server running). Expected: all pass, build exit 0.
- [ ] **Step 7: Check the routes by hand** on `npm run dev` (dev: no `X-Real-IP` counts as home): `curl -s -XPOST localhost:<port>/api/share/hello -d '{"role":"receive","name":"Ria"}'` → `{peerId, peerToken, name:"Ria (guest)", guest:true}`; `curl -N "localhost:<port>/api/share/events?peerId=..&peerToken=.."` prints `event: peers`; `curl -s -XPOST .../hello -H 'X-Real-IP: 100.101.1.2' -d '{"role":"send"}'` → 403 `lanOnly`. Stop the dev server.
- [ ] **Step 8: Docs.** `CLAUDE.md` §8: a "Nearby Share" entry (libs, routes, the contract summary: SSE events, signal types, pairing, 30 s expiry, 60 s request timeout, injection, relay limits, guest-name rule, that it never depends on the Drive), ending with one line per client: **Web** (`components/share/`, Sleek tile, Nebula dock panel, `/share` guest page), **Android app** (phone only, `stream-webrtc-android`, foreground service, saves to Downloads), **iOS app** (`stasel/WebRTC`, the first third-party package, background task, Files/Photos), **macOS app** (opens `<lanUrl>/share` in the web window). §13: the nginx location for `/api/share/` needs `proxy_request_buffering off; proxy_buffering off; client_body_buffer_size 1m;` so relay pieces are never spooled to disk, the hub must run one Next process (not pm2 cluster mode) because presence is in memory, and the off-LAN check `curl -XPOST -H 'X-Real-IP: 192.168.1.5' <tailscale address>/api/share/hello` → 403. `README.md`: a short "Nearby Share" section (what it does, home Wi-Fi only, guests at `/share`, nothing stored on the hub, the nginx lines).
- [ ] **Step 9: Commit** `lib/share*.ts app/api/share tests/share*.test.mjs CLAUDE.md README.md` - "Nearby Share: hub signalling, relay and docs".

### Task 2: Web (Sleek tile, Nebula panel, `/share` guest page)

**Files:**
- Create: `components/share/shareProtocol.ts` (pure), `components/share/shareClient.ts` (no React: hub calls, SSE, RTCPeerConnection, relay), `components/share/useNearbyShare.ts`, `components/share/NearbyShare.tsx`, `components/share/GuestName.tsx`, `app/share/page.tsx`
- Modify: `components/sleek/SleekHome.tsx` (Section `"share"`, tile), `components/sleek/nav.ts` (`{ k: "share" }`, `SCREEN_KINDS`), `components/sleek/SleekApp.tsx` (render), `components/nebula/Dock.tsx` (`PanelKind` `"share"`, item), `components/nebula/NebulaApp.tsx` (`PANELS`, case), `components/drive/LanOnly.tsx` (optional `href` prop that overrides the Drive link), `CLAUDE.md` (§8 Nearby Share web line, §9 if a new shared piece appears), `README.md` (Nearby Share section: using it on the web)
- Test: `tests/shareProtocol.test.mjs`

**Interfaces:**
- Consumes: Task 1's HTTP contract (Global Constraints); `LanOnly` (`components/drive/LanOnly.tsx`); `/api/net`.
- Produces (`components/share/shareProtocol.ts`, pure, no DOM):
  - `type Ctl = { t: "offer"; id: string; name: string; size: number; mime: string } | { t: "accept" | "done" | "received" | "cancel"; id: string } | { t: "close" }`
  - `encodeCtl(m: Ctl): string`, `parseCtl(s: string): Ctl | null` (null on bad JSON, unknown `t`, missing fields, over 4096 bytes)
  - `newFileId(): string`, `CHUNK = 65536`, `HIGH_WATER = 4194304`, `LOW_WATER = 1048576`, `MAX_IN_FLIGHT = 3`, `RELAY_PIECE = 1048576`, `CONNECT_TIMEOUT_MS = 10000`, `BIG_FILE = 2147483648`
  - `sliceRanges(size: number, step: number): Array<[number, number]>`
  - `class Incoming { constructor(size: number); add(n: number): "ok" | "over"; finish(): "ok" | "short" }`
  - `cleanFileName(name: string, taken: Set<string>): string`
  - `deviceKind(coarse: boolean, minSide: number): "phone" | "tablet" | "computer"`
  - `needsBigFileWarning(size: number): boolean`
  - `class Speed { constructor(now: () => number); add(bytes: number): void; perSecond(): number }` (2 s window)
  - `pendingCopy(name: string, reason: "declined" | "busy" | "timeout"): string`
- `components/share/NearbyShare.tsx`: `export default function NearbyShare({ account }: { account: string | null })` used by Sleek, Nebula and `/share`.

- [ ] **Step 1: Write the failing tests** in `tests/shareProtocol.test.mjs`:
  - `ctl round trip`: every `Ctl` shape survives `parseCtl(encodeCtl(m))`; `parseCtl("{")`, `parseCtl('{"t":"nope"}')`, `parseCtl('{"t":"offer","id":"a"}')` and a 5000-byte string are `null`.
  - `chunking`: `sliceRanges(150000, 65536)` → `[[0,65536],[65536,131072],[131072,150000]]`; `sliceRanges(0, 65536)` → `[]`.
  - `partial file is discarded` / size check: `new Incoming(10)`: `add(6)` → `"ok"`, `finish()` → `"short"`, `add(5)` → `"over"`; exact 10 → `finish()` `"ok"`.
  - `file names`: `cleanFileName("../a/b:c.txt", new Set())` → `"_a_b_c.txt"`; `cleanFileName(".env", new Set())` → `"env"`; `cleanFileName("", new Set())` → `"file"`; with `taken = {"a.jpg"}`, `cleanFileName("a.jpg", taken)` → `"a (2).jpg"`; a 300-char name ending `.mp4` → 200 chars ending `.mp4`.
  - `large file warning`: `needsBigFileWarning(2147483648)` false, `needsBigFileWarning(2147483649)` true.
  - `device`: `deviceKind(true, 390)` phone, `deviceKind(true, 820)` tablet, `deviceKind(false, 390)` computer.
  - `copy`: `pendingCopy("Ria (guest)", "busy") === "Ria (guest) is receiving from someone else"`, `"declined"` → `"Ria (guest) declined"`, `"timeout"` → `"Ria (guest) didn't answer"`.
  - `speed`: 1 MB added at t=0 and 1 MB at t=1000, `perSecond()` at t=1000 is 1000000; at t=3500 it is 0.
- [ ] **Step 2:** Run `node --test tests/shareProtocol.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `components/share/shareProtocol.ts`.**
- [ ] **Step 4:** Run `node --test tests/shareProtocol.test.mjs`. Expected: PASS.
- [ ] **Step 5: Implement `shareClient.ts`** as `class ShareClient extends EventTarget` with `start(role, name?)`, `request(peerId)`, `answer(from, accept: boolean)`, `addFiles(files: File[])`, `cancel(id)`, `close()`, `leave()`, and events `state`, `peers`, `files`. It follows the peer protocol exactly (sender is offerer, `ctl` channel, `f:<id>` channels, back-pressure via `bufferedamountlow`, 10 s relay switch, relay PUT/GET loops with retry on 429/204, `bye` on `pagehide`). `useNearbyShare.ts` wraps it for React (one client per mounted screen, `leave()` on unmount, survives the dev double mount by creating the client inside the effect).
- [ ] **Step 6: Implement the UI.** `NearbyShare.tsx`: off LAN (`/api/net` `home:false` or a 403 `lanOnly`) renders `<LanOnly href={lanUrl + "/share"} />`; otherwise the Send/Receive choice, the live receiver list (device icon `Smartphone`/`Tablet`/`Laptop`, a "Guest" pill when `guest`), the request prompt, and the connection view with `Add files` (file input `multiple`, plus drag and drop), per-file rows and `Close connection`, all copy from Global Constraints. `GuestName.tsx` shown on `/share` when `account` is null: name stored in `localStorage["share-guest-name"]`, errors mapped from 400/409. `app/share/page.tsx`: no redirect, `getSession()?.username ?? null` passed as `account`, Sleek look on its own. Sleek: tile `{ key: "share", title: "Nearby Share", subtitle: "Send files to a device", icon: Share2, accent: "from-teal-500 to-emerald-600" }`, screen renders `<NearbyShare account={username} />`. Nebula: dock item `{ key: "share", label: "Nearby Share", icon: Share2, hue: "45 212 191" }` (not `driveOnly`), panel renders the same component.
- [ ] **Step 7:** Run `node --test tests/*.test.mjs`, `npx tsc --noEmit`, `npm run build` (no dev server). Expected: pass, exit 0.
- [ ] **Step 8: Two-browser check** on `npm run dev`: tab A signed in opens Sleek Nearby Share, Receive; tab B (private window) opens `/share`, enters `Ria`, Send, sees A, taps it; A accepts; B adds two files (one about 300 MB) while the first is going; both show progress; A saves both and the bytes match (`shasum`); B tries the name `admin` and gets the nameTaken copy. Then force relay by blocking `ctl` (temporarily set `CONNECT_TIMEOUT_MS` to 0 in a local edit, reverted after) and see the relay banner and a correct file. Nebula dock panel opens the same screen.
- [ ] **Step 9: Docs and commit.** Update the §8 web line and the README section. Commit `components/share app/share components/sleek/SleekHome.tsx components/sleek/nav.ts components/sleek/SleekApp.tsx components/nebula/Dock.tsx components/nebula/NebulaApp.tsx components/drive/LanOnly.tsx tests/shareProtocol.test.mjs CLAUDE.md README.md` - "Nearby Share: web, Nebula panel and guest page".

### Task 3: Android phone

**Files:**
- Modify: `experiences/android-app/app/build.gradle.kts` (`implementation("io.getstream:stream-webrtc-android:1.3.10")`)
- Create: `.../data/ShareProtocol.kt` (pure), `.../data/ShareApi.kt` (hello/signal/bye/relay + okhttp-sse events against `lanBase`), `.../data/ShareSession.kt` (PeerConnectionFactory, channels, transfer engine, temp files, saving), `.../ShareService.kt` (foreground service), `.../ui/sleek/SleekShare.kt`
- Modify: `.../data/HomeRepository.kt` (`val share`), `.../ui/sleek/SleekHome.kt` (`Section.SHARE`), `.../ui/sleek/SleekApp.kt` (nav), `.../ui/sleek/Lucide.kt` (add `Share2` from lucide-react 0.408 `share-2`), `app/src/main/AndroidManifest.xml` (`ShareService`, `foregroundServiceType="dataSync"`), `experiences/android-app/README.md`, `CLAUDE.md` (§11c line, §8 Android line)
- Test: `.../test/java/com/chandrabindu/home/data/ShareProtocolTest.kt`

(`...` = `experiences/android-app/app/src/main/java/com/chandrabindu/home`.)

**Interfaces:**
- Consumes: Task 1's HTTP contract; `repo.lanBase: StateFlow<String?>`, `repo.refreshLan()`, `client.token` (`HomeRepository`); the Drive's byte formatter and pickers in `SleekDrive.kt`.
- Produces (`ShareProtocol.kt`, no Android imports): `sealed interface Ctl` (`Offer(id, name, size, mime)`, `Accept(id)`, `Done(id)`, `Received(id)`, `Cancel(id)`, `Close`); `fun encodeCtl(m: Ctl): String`; `fun parseCtl(s: String): Ctl?`; `fun sliceRanges(size: Long, step: Int): List<LongRange>`; `class Incoming(size: Long) { fun add(n: Int): Boolean /* false = over */; fun complete(): Boolean }`; `fun cleanFileName(name: String, taken: Set<String>): String`; `fun shouldPause(buffered: Long): Boolean` (`> 4194304`); `fun pendingCopy(name: String, reason: String): String`; `const val CHUNK = 65536`, `HIGH_WATER = 4194304L`, `LOW_WATER = 1048576L`, `MAX_IN_FLIGHT = 3`, `RELAY_PIECE = 1048576`, `CONNECT_TIMEOUT_MS = 10_000L`.
- Produces (`ShareSession`): `class ShareSession(context, api: ShareApi, scope)` with `state: StateFlow<ShareUiState>`, `start(role)`, `request(peerId)`, `answer(from, accept)`, `addFiles(uris: List<Uri>)`, `cancel(id)`, `close()`, `leave()`.

- [ ] **Step 1: Write the failing tests** in `ShareProtocolTest.kt` with the same cases and values as Task 2's `ctl round trip`, `chunking`, `partial file is discarded`, `file names` and `copy` tests, plus `shouldPause(4194304)` false and `shouldPause(4194305)` true, and `parseCtl` of a JSON with an extra unknown field still parses.
- [ ] **Step 2:** Run `./gradlew :app:testDebugUnitTest --tests '*ShareProtocolTest*'` in `experiences/android-app`. Expected: FAIL, unresolved references.
- [ ] **Step 3: Implement `ShareProtocol.kt`** (use `org.json`, as the app already does).
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Implement `ShareApi.kt` and `ShareSession.kt`.** `PeerConnectionFactory.initialize` once with the application context; `RTCConfiguration(emptyList())` with `sdpSemantics = UNIFIED_PLAN`; the sender creates `ctl` and `f:<id>` channels; back-pressure with `DataChannel.bufferedAmount()` and `Observer.onBufferedAmountChange`; receivers write each `f:<id>` straight into `cacheDir/share/<id>.part` with a `FileOutputStream`, then on `done` with `Incoming.complete()` copy into `MediaStore.Downloads` (API 29+) or `getExternalFilesDir(DIRECTORY_DOWNLOADS)` (26 to 28, as `DriveMedia.kt` does), delete the part file, and send `received`; any unfinished part file is deleted on cancel, close, `gone` or `leave()`. Hello sends `device` from `smallestScreenWidthDp`. Relay mode exactly as the contract. Every call goes to `lanBase.value`; a null base stops the session with the off-LAN copy.
- [ ] **Step 6: `ShareService`**: started while connected with files in flight, `startForeground` with a notification `Nearby Share` / `Sending 2 files` or `Receiving 2 files`, stopped when none are in flight or the session closes; `onTimeout` closes the session.
- [ ] **Step 7: UI.** `Section.SHARE("Nearby Share", "Send files to a device", Tw.teal500, Tw.emerald500)` with `Lucide.Share2`, phone home grid only (the TV rail is untouched). `SleekShare.kt`: the same states and copy as Global Constraints; pickers: `PickMultipleVisualMedia` and `OpenMultipleDocuments` as in `SleekDrive.kt`; calls `repo.refreshLan()` on open.
- [ ] **Step 8:** Run `./gradlew :app:testDebugUnitTest` and `scripts/build-apk.sh`. Expected: tests pass, APK built. Note the APK size change in the commit message body.
- [ ] **Step 9: Device check** against a dev hub on the LAN: the phone receives a 1 GB file from a browser (memory in Android Studio's profiler stays flat), and sends a photo to a browser; turning Wi-Fi off mid-file marks it `Failed` on both sides.
- [ ] **Step 10: Docs and commit.** README (Nearby Share), CLAUDE.md §11c and the §8 Android line. Commit the files above - "Nearby Share: Android phone".

### Task 4: iOS

**Files:**
- Modify: `experiences/ios-app/Chandrabindu.xcodeproj/project.pbxproj` (an `XCRemoteSwiftPackageReference` for `https://github.com/stasel/WebRTC.git`, requirement `exactVersion 159.0.0`; an `XCSwiftPackageProductDependency` `WebRTC`; the product in the app target's `packageProductDependencies` and Frameworks build phase), commit the resulting `Chandrabindu.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved`
- Create: `Chandrabindu/State/ShareProtocol.swift` (pure), `Chandrabindu/Hub/ShareClient.swift` (hello/signal/bye/relay + SSE over `URLSession.bytes` against `lanBase`), `Chandrabindu/State/ShareSession.swift` (`@Observable`, WebRTC engine, temp files, background task), `Chandrabindu/UI/Share/ShareScreen.swift`
- Modify: `Chandrabindu/UI/Sleek/HomeView.swift` (section), `Chandrabindu/State/NavStack.swift` (`Screen.share`), the screen switch that renders `Screen` cases, `Config/Info.plist` (`NSLocalNetworkUsageDescription` "Finds and sends files to devices on your home Wi-Fi.", `NSPhotoLibraryAddUsageDescription` "Saves photos and videos you receive with Nearby Share."), `experiences/ios-app/README.md`, `CLAUDE.md` (§8 iOS line)
- Test: `ChandrabinduTests/ShareProtocolTests.swift`, `ChandrabinduTests/ShareSessionTests.swift`

**Interfaces:**
- Consumes: Task 1's HTTP contract; `HomeStore.lanBase: URL?`, `HomeStore.refreshLan()`, the session token; the PhotosPicker (originals, as files) and `fileImporter` path the Drive upload uses; `StubProtocol` for tests.
- Produces (`ShareProtocol.swift`, Foundation only): `enum Ctl: Equatable { case offer(id: String, name: String, size: Int64, mime: String), accept(String), done(String), received(String), cancel(String), close }`; `func encodeCtl(_ m: Ctl) -> String`; `func parseCtl(_ s: String) -> Ctl?`; `func sliceRanges(size: Int64, step: Int) -> [Range<Int64>]`; `struct Incoming { init(size: Int64); mutating func add(_ n: Int) -> Bool; var complete: Bool }`; `func cleanFileName(_ name: String, taken: Set<String>) -> String`; `func shouldPause(buffered: UInt64) -> Bool`; `func pendingCopy(name: String, reason: String) -> String`; `enum ShareLimits { static let chunk = 65536, highWater: UInt64 = 4194304, lowWater: UInt64 = 1048576, maxInFlight = 3, relayPiece = 1048576, connectTimeout: Duration = .seconds(10) }`.
- Produces (`ShareSession`): `@MainActor @Observable final class ShareSession` with `start(role:)`, `request(_ peerId:)`, `answer(_ from:, accept:)`, `add(files: [URL])`, `cancel(_ id:)`, `close()`, `leave()`, `backgroundExpired()`; transport behind `protocol ShareTransport` (`send(ctl:)`, `close()`) so tests use a fake.

- [ ] **Step 1: Write the failing tests.** `ShareProtocolTests.swift`: the same cases and values as Task 2's `ctl round trip`, `chunking`, `partial file is discarded`, `file names`, `copy`, plus `shouldPause(buffered: 4194305)` true. `ShareSessionTests.swift` `background expiry closes the session`: a session connected over a fake `ShareTransport` with one finished and one half-received file; `backgroundExpired()` → the fake saw `.close`, the half file's row is `Failed` with `iPhone stopped the transfer in the background`, its temp file no longer exists, the finished file is kept. `hello goes to the LAN base`: with `StubProtocol`, `ShareClient.hello` posts to `<lanBase>/api/share/hello` with the Bearer header and sends nothing when `lanBase` is nil.
- [ ] **Step 2:** Run `scripts/build-ios.sh --test`. Expected: FAIL to compile (types missing).
- [ ] **Step 3: Add the package** (pbxproj edits above), then `xcodebuild -resolvePackageDependencies -project Chandrabindu.xcodeproj`. Expected: `Package.resolved` lists `webrtc` at `159.0.0`.
- [ ] **Step 4: Implement `ShareProtocol.swift`, `ShareClient.swift`, `ShareSession.swift`.** `RTCPeerConnectionFactory` with `RTCConfiguration()` (`iceServers = []`, `sdpSemantics = .unifiedPlan`); the sender creates `ctl` and `f:<id>` channels; back-pressure from `RTCDataChannel.bufferedAmount` and `dataChannel(_:didChangeBufferedAmount:)`; received bytes go straight into a `FileHandle` at `FileManager.temporaryDirectory/share/<id>.part`; on `done` with `complete`, rename to the cleaned name in `share/done/` and send `received`. Done rows offer `Save to Files` (`fileExporter` with the URL, move) and, for image and video types, `Save to Photos` (`PHPhotoLibrary` add-only, `creationRequestForAssetFromImage/Video(atFileURL:)`). Background: on `scenePhase == .background` with files in flight, `UIApplication.shared.beginBackgroundTask(withName: "NearbyShare") { session.backgroundExpired() }`, ended when no files are in flight. Device from `UIDevice.current.userInterfaceIdiom`.
- [ ] **Step 5: UI.** `HomeSection(id: "share", title: "Nearby Share", subtitle: "Send files to a device", symbol: "dot.radiowaves.left.and.right", accent: [Tw.teal500, Tw.emerald500], screen: .share)`; `ShareScreen` with the states and copy of Global Constraints, the iOS background line shown whenever connected, `store.refreshLan()` on appear, off-LAN copy when `lanBase` is nil.
- [ ] **Step 6:** Run `scripts/build-ios.sh --test`. Expected: all tests pass.
- [ ] **Step 7: Device check** (`scripts/build-ios.sh --device`, dev hub on the LAN): receive a 1 GB video from a browser and save it to Photos; send a Live Photo original from PhotosPicker to a browser; background the app mid-transfer and see the browser get `<name> closed the connection` once the background time ends.
- [ ] **Step 8: Docs and commit.** README (Nearby Share, the WebRTC package and its size), CLAUDE.md §8 iOS line noting the first third-party package. Commit the files above incl. `Package.resolved` - "Nearby Share: iOS".

### Task 5: macOS (the web page in the app's window)

**Files:**
- Modify: `experiences/macos-app/Sources/ChandrabinduBar/AppState.swift` (split the LAN probe out of `refreshDrive()` into `refreshLan()`, which runs whatever the Drive status is; Drive and Share both read `lanBase`), `.../FullAppWindow.swift` (blob downloads), `.../Views/HomeView.swift` (a `ShareRow` next to `DriveRow`), `.../AppDelegate.swift` (wire `openShare`), `experiences/macos-app/README.md`, `CLAUDE.md` (§11b, §8 macOS line)
- Create: `experiences/macos-app/Sources/ChandrabinduBar/DownloadPolicy.swift`
- Test: `experiences/macos-app/Tests/ChandrabinduBarTests/DownloadPolicyTests.swift`

**Interfaces:**
- Consumes: Task 2's `/share` page at runtime only (this task builds and tests without it); `HubClient.probeLan(_:hubId:)`, `HubClient.normalize`, `FullAppWindowController.load(base:path:token:)`.
- Produces: `enum DownloadPolicy { static func forAction(shouldPerformDownload: Bool) -> Bool; static func forResponse(disposition: String, canShowMIMEType: Bool) -> Bool }` (the response rule moved from `FullAppWindow.swift` unchanged); `AppState.lanBase: String?`, `AppState.lanChecked: Bool`, `AppState.refreshLan() async`, `AppState.shareTapped()`, `AppState.openShare: (String) -> Void`.

- [ ] **Step 1: Write the failing tests** in `DownloadPolicyTests.swift`: `forAction(shouldPerformDownload: true)` true, `false` false; `forResponse(disposition: "attachment; filename=a.cnbdu", canShowMIMEType: true)` true, `("inline", true)` false, `("", false)` true.
- [ ] **Step 2:** Run `swift test` in `experiences/macos-app`. Expected: FAIL, `DownloadPolicy` not found.
- [ ] **Step 3: Implement `DownloadPolicy.swift`** and use it in `FullAppWindow.swift`: add `webView(_:decidePolicyFor navigationAction:preferences:decisionHandler:)` that answers `.download` when `DownloadPolicy.forAction(shouldPerformDownload: navigationAction.shouldPerformDownload)`, else `.allow` (this makes the share page's `<a download href="blob:...">` save into Downloads through the existing `WKDownloadDelegate`).
- [ ] **Step 4:** Run `swift test`. Expected: PASS.
- [ ] **Step 5: Split the LAN probe.** `refreshLan()` keeps today's rules (metadata `lanUrl` + `hubId`, probe with no token and a 2 s timeout, cleared first and on sign-out and hub change, generation counter); `refreshDrive()` only checks `/api/drive/status` and reads `lanBase`. `ShareRow`: symbol `dot.radiowaves.left.and.right`, title `Nearby Share`, always shown when signed in, `Only available on the home Wi-Fi` when `lanChecked && lanBase == nil`; `shareTapped()` calls a new `var openShare: (String) -> Void` closure, wired in `AppDelegate.swift` next to `openDrive` as `self?.openFullApp(base: lan, path: "/share")` (the token cookie is set for the LAN host the same way).
- [ ] **Step 6:** Run `swift test` and `scripts/build-app.sh`, then `--snapshot /tmp/panel.png` to see the row. Expected: tests pass, app builds, the row shows.
- [ ] **Step 7: Check against a dev hub with Task 2 merged** (or its branch): the row opens `/share` signed in as the Mac's account, a browser sends a file and it lands in `~/Downloads` with the Glass sound; the Mac sends a file picked in the open panel.
- [ ] **Step 8: Docs and commit.** README and CLAUDE.md §11b: the Nearby Share row, that it is the web page (files are held in memory until done, the 2 GB warning applies, closing the window stops a transfer). Commit the files above - "Nearby Share: macOS row opening the share page".
