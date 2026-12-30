# Chandrabindu Smart Home

A password-protected dashboard to control your Tuya / SmartLife devices
**locally over your Wi-Fi** (via [tuyapi](https://github.com/codetheweb/tuyapi)).
The Tuya cloud is used only once, during setup, to discover your devices,
rooms and local keys. After that the app talks directly to the devices on your
LAN — no cloud dependency for day-to-day control.

It lists your **rooms → devices → actions** with your own device/switch names.

---

## Setup (all in the browser — no `.env` needed)

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. On first run you'll see the **onboarding wizard**:

1. **Create an admin password.** Used to log in from then on (stored hashed).
2. **Connect Tuya cloud (one-time sync).** Enter your Access ID / Secret and
   pick your region → the app pulls your rooms, devices and local keys.
   - If the credentials fail, you'll get a **manual device form** instead —
     add devices by ID + local key + name + type + room.

That's it. From then on the app logs in with your password and controls
everything locally.

### Prerequisites in platform.tuya.com (for the cloud sync)

The sync needs an active cloud project:

1. **Subscribe to IoT Core** — Cloud → your project → *Service API* →
   *Go to Authorize* → subscribe to **IoT Core** (free trial is fine). Renew it
   if it has expired (otherwise the sync returns a "subscription expired" error).
2. **Link your SmartLife app account** — Cloud → *Devices* → *Link App Account*
   → scan the QR with your SmartLife app. Otherwise the sync returns 0 devices.
3. Make sure the project's **Data Center** matches the region you pick in setup.

You can skip the cloud entirely and add everything via the manual form.

---

## Using it

- **Rooms → devices → actions.** Expand a device to toggle its switches, set
  fan speed, dim, etc. Controls use your custom names from the app.
- **Rename / move** a device to another room — local edits that survive re-syncs.
- **Settings → Advanced** (gear icon): re-sync from cloud, edit Tuya
  credentials, and add devices manually.
- Status polls every ~10s while a device is expanded.

> **The machine running this must be on the same Wi-Fi as the devices.**
> tuyapi discovers and controls devices over the LAN (UDP broadcast + TCP).
> If a device shows **Unreachable**, see Troubleshooting.

---

## How it works

- `lib/tuya.ts` — cloud client used only at sync time (HMAC signing, token
  cache). Pulls devices, rooms, and per-device functions joined with their
  local **dp ids** and custom names (from `shadow/properties`).
- `lib/local.ts` — tuyapi control: one discovery pass caches device IPs, a
  keep-alive connection pool, protocol auto-detect (3.4→3.3→3.5→3.1),
  per-device serialization, and operation timeouts.
- `lib/config.ts` — `data/config.json`: hashed admin password, session secret,
  Tuya creds (written `0600`).
- `lib/store.ts` — `data/catalog.json` (synced devices) + `data/overrides.json`
  (your local edits), merged into the room → device model.
- `lib/auth.ts` — signed session cookie; every page and API route verifies it
  server-side.

### API routes (all session-guarded except onboarding/login)

| Route | Purpose |
|---|---|
| `POST /api/onboarding/password` | first-run: set admin password |
| `POST /api/auth/login` · `POST /api/auth/logout` | session |
| `POST /api/sync` | cloud → local catalog (creds in body or stored) |
| `GET`/`PUT /api/credentials` | view (masked) / update Tuya creds |
| `GET /api/rooms` · `POST /api/rooms` · `PATCH /api/rooms/[id]` | rooms model / create / rename |
| `GET /api/devices/[id]/functions` | controllable actions |
| `GET /api/devices/[id]/status` | live LAN status |
| `POST /api/devices/[id]/commands` | send a validated command (LAN) |
| `PATCH /api/devices/[id]` | rename / move device |
| `POST /api/devices/manual` | add a device by hand (+ LAN discovery) |

---

## Home Drive (optional)

A file drive on an external disk plugged into the hub, available on the home
Wi-Fi only. It is off until `DRIVE_ROOT` is set.

1. Plug the disk into the hub and find its UUID: `sudo blkid`.
2. Mount it by UUID in `/etc/fstab` (use `nofail` so a missing disk never blocks boot; ext4 is recommended, exFAT and
   NTFS also work):

   ```
   UUID=<uuid>  /mnt/drive  ext4  defaults,nofail  0  2
   ```

   then `sudo mkdir -p /mnt/drive && sudo mount -a`.
3. Make it owned by the user the app runs as: `sudo chown -R <app-user>: /mnt/drive`.
4. Add `DRIVE_ROOT=/mnt/drive` to the app's `.env` and restart the app.
5. Optional, for video thumbnails: `sudo apt install ffmpeg`.

**Theatre** (its own tile next to Drive) shows the drive's films and series the way the TV apps do: Home, Films and
Series, with the same player, subtitles and "up next"; everything else is behind "All files". It works with a mouse, touch or the arrow keys.
Continue watching belongs to the person: what they start on one TV goes on on the other TV or here.
Hold or right-click a card there to remove it from Continue watching: every device forgets it was played, and your likes stay.
In the player, hold the right half of the picture for 2x forward, the left half for 2x back.

Optional env: `HUB_LAN_URL` (the hub's address on the home Wi-Fi, used by "Open on
home Wi-Fi" links; defaults to the first LAN IPv4) and `LAN_SUBNETS` (comma-separated
CIDRs that count as home, e.g. `192.168.68.0/24`).

**Security step.** The home check trusts the `X-Real-IP` header that nginx sets, so
the Next server must listen on 127.0.0.1 only, or anyone who can reach port 3000
could fake it. First watch for a few minutes that nothing connects to :3000 from
outside: `ss -tnp state established '( sport = :3000 )'` should list only
127.0.0.1 peers. Then start the app with `-H 127.0.0.1` (pm2: args
`start -- -H 127.0.0.1`) and restart it.

nginx must also overwrite the header in the location that proxies to the app:
`proxy_set_header X-Real-IP $remote_addr;` (the hub already has this, keep it).
Check from outside the home network (e.g. over Tailscale): a request with a forged
header, `curl -H 'X-Real-IP: 192.168.1.5' <hub>/api/drive/list`, must get 403 `lanOnly`.

Uploads are resumable, never overwrite existing files, and partial uploads
older than 24 hours are removed.

The drive holds two folders. Nothing else on it is shown to anybody:

- **`Theatre/`**: all films and series, and what describes them (`Theatre/Library`). Everyone in the house sees it; the
  admin can change it.
- **`Drive/<person>/`**: each person's own folder, for everything else. It has their username, unless
  `driveFolders` in `data/config.json` gives another name: `"driveFolders": { "admin": "Joy" }`.

The Drive screen shows **My Drive** (your own folder), **Shared by others** and **Theatre**. A person's folder is private,
from the admin too. They can turn on "Visible to everyone in the house" for any file or folder in it, and it then shows
under Shared by others for everybody else;
a shared folder shares everything inside it, including files added later. Others
can view, stream and download shared items but never change them. The shared list is
kept in `data/driveShares.json` and included in backups.

Upgrading a hub from before these two folders: stop the app, move the films, series and `Library` into `Theatre/` and each person's
folder into `Drive/`, and put `Theatre/` in front of every path in `Theatre/Library/library.json`. Until then the Drive looks empty.

### Adding films and shows

What to put on the drive so a film or show looks and plays right on the TVs. Never
overwrite a video that is already there.

1. **Subtitles are always English.** A film or show in an Indian language gets a second file, that language
   written in English letters and not in its own script: a Hindi film has `<video name>.en.srt` and
   `<video name>.hi.srt`, and the second reads "kitne aadmi the". For everything else (a Japanese film, say)
   English is enough. Any other language only when it is asked for.
2. **Video.** In the drive's `Theatre` folder, one folder per film ("Corpse Bride (2005)"), one folder per show with one per season.
   AC3 and DTS sound doesn't play on the Fire TV Stick with Vega: make it AAC before copying.
3. **Subtitles.** Check the video for English text subtitles inside it (`ffprobe`). If there
   are none, put `<video name>.en.srt` beside the video, in UTF-8. Open the file first: some
   downloads name another format `.srt`, and it has to be converted. Take out advert lines.
   Check it against that exact copy: a subtitle made for another cut or release runs
   early or late. Picture subtitles (PGS) don't show on the Vega TV, nor do subtitles
   inside a film the Vega app can't read itself (AV1), so those need the `.srt` too.
4. **Pictures**, in `Theatre/Library/pictures`: `<name>-poster.jpg` (standing, about 780 px wide, the
   card) and `<name>-fanart.jpg` (lying, up to 1920 px, the large picture; best with the left side dark for
   the text). Leave out advert pictures.
5. **The library.** One file, `Theatre/Library/library.json`, says what everything is. The TVs build
   their rows, search and suggestions from it. Every path in it starts at the top of the drive, so with `Theatre/`.

   ```json
   { "films": [ { "file": "Theatre/Corpse Bride (2005)/film.mp4", "title": "Corpse Bride", "year": 2005,
                  "description": "What it is about.", "genres": ["Animation", "Romance"],
                  "keywords": ["stop motion", "wedding", "Tim Burton"],
                  "rating": "PG",
                  "poster": "Theatre/Library/pictures/corpse-bride-poster.jpg",
                  "backdrop": "Theatre/Library/pictures/corpse-bride-fanart.jpg" } ],
     "series": [ { "folder": "Theatre/Lost", "title": "Lost", "year": 2004, "description": "What the show is about.",
                   "genres": ["Drama", "Mystery"], "keywords": ["island"], "poster": "…", "backdrop": "…",
                   "seasons": [ { "season": 1, "episodes": [
                     { "episode": 1, "file": "Theatre/Lost/Season 1/Lost.S01E01.mkv", "title": "Pilot",
                       "description": "What the episode is about.", "nextAt": 2465 } ] } ] } ] }
   ```

   - **Descriptions**: one to three short sentences in your own words, about 200 characters, with nothing given away.
   - **Genres**: two or three, the main one first, in words already used in the file where they fit. Each genre is a row.
     After them, in the same list, every **group** that fits ("Mind-benders", "Christmas films", "From great directors",
     "Under 100 minutes"): each is a row too, for someone who doesn't know what to watch. Three titles make a new group; the narrower, the better.
   - **`rows`** (at the top of the file, beside `films`): the narrow groups ("Eerie vibes", "First love", "Under the sea").
     Each person sees up to 15 of them, first on the page: the hub weighs their likes and dislikes and what they are watching.
     Until they like or watch something, it is this order. Every other row follows, the widest last, so "Animation" ends up at the bottom.
   - **Keywords**: about ten things someone might search for: subject, place, mood, director, lead actors.
   - **Rating**: its age certificate, from a source that says so: India's (U, UA 13+, A) if you can find it, else the UK's
     or the US's. For one meant for adults also `"warnings": ["strong violence", "drug use"]`, the reasons in a few words
     each: it then asks before it starts (below).
   - `found` is the hub's own: the words "Search with AI" found a title by, so the ordinary search finds it too. Nothing
     shows it. Leave it as it is, and start each edit from the hub's current file.
   - **`nextAt`** (optional, episodes only): how many whole seconds into the episode the players offer the next one, so nobody
     has to sit through the credits. Set it to where the story is over: after any scene that follows the credits. The episode
     counts as watched from there. Without it the next episode is offered 5 seconds before the end.
   - Never change a series' `folder`: saved places and likes hang on it. Season 0 is Specials.
6. **About.** What the players' About button shows. One file per film or series, `Theatre/Library/about/<name>.json`, named in its
   entry in `library.json`: `"about": "Theatre/Library/about/lost.json"`.

   ```json
   { "directors": ["Jack Bender"], "description": "A longer one than in the library.",
     "cast": [ { "name": "Matthew Fox", "character": "Dr. Jack Shephard", "photo": "Theatre/Library/people/matthew-fox.jpg" },
               { "name": "Henry Ian Cusick", "character": "Desmond Hume", "from": "2x1" } ],
     "trivia": ["The lead actor hid a broken ankle for weeks, afraid of being replaced."],
     "episodes": { "1x1": { "year": 2004, "directors": ["J.J. Abrams"], "description": "…", "cast": [], "trivia": ["…"] } } }
   ```

   - **`description`**: 300 to 550 characters for a film or show, 220 to 420 for an episode, in your own words.
   - **`trivia`**: up to 10 stories from behind the scenes that only real fans know: fights, sackings, pranks, injuries, scenes that
     went wrong. Never awards, box office, "based on a book" or other encyclopedia facts. Each one read in an interview or a making-of
     piece, with "is said to" for hearsay; three good ones beat ten dull ones. An episode shows its own first, then the show's.
   - **`cast`**: 6 to 12 people, the main ones first. No `photo` shows a plain figure. `[]` when there is nobody to name.
     **One photo per person**, `Theatre/Library/people/<name>.jpg`, about 320 px: look for it there before fetching another.
   - **Nothing given away**, in the names and trivia either. `from` (a series only) hides someone until that episode.
   - `episodes` (a series only) has every episode, under season x episode. Its `cast` is the guests.
7. **Check.** The checksums match, then `node scripts/check-library.mjs <the drive's folder>` says
   "The library is complete." It names broken paths, missing details and videos nobody listed. Those show nowhere
   in Theatre, so family videos belong in someone's own folder. The TV reads the library each time Drive opens, so close Drive and
   open it again to see a new film.
8. **Tidy up.** With the checksums matching, the copy on your computer can go.

### Asking before a film starts

The web's Theatre and both TVs can ask something before a film or series plays, and play it only after a yes. All of it
is in `data/confirmations.json` on the hub, read each time something is about to play: change the file and the next film
follows it, with nothing to restart or update. The hub writes the file with one question in it, for titles rated for adults:

```json
{ "confirmations": [ {
  "id": "adult-18",
  "when": { "ratings": ["A", "18", "18+", "R18", "NC-17", "X", "TV-MA"] },
  "title": "For adults only",
  "html": "<p style='text-align:center'><img src='/confirmations/18.png' width='96' alt='18+'></p><p><b>{title}</b> is rated <b>{rating}</b> because of {warnings}.</p>",
  "accept": "I am 18 or older",
  "deny": "Go back" } ] }
```

- **`when`** picks the films and series, by `ratings`, `titles`, `genres`, `keywords` and `kinds` (`"film"`, `"series"`), as
  `library.json` has them. One match in each list you give is enough; `{}` means everything in the library.
- **`html`**: headings, paragraphs, lists, bold, italic, underline, `<small>`, `style="text-align:center"`,
  `style="color:#ff8800"` and pictures. `{title}`, `{rating}` and `{warnings}` are filled in. Put your own picture (png, jpg
  or webp) in `data/confirmations/` and name it: `<img src="quiet.png" width="200">`. Pictures from the internet don't show.
- Several questions for one film come one after another, in the file's order.
- A yes is remembered for that person and that film, or the whole series. **Give a question a new `id` to ask everyone again.**
- A mistake in the file changes nothing: the last good questions stay. `node scripts/check-library.mjs <the drive's folder>`,
  run from the app's folder, says what is wrong.

It asks, it doesn't lock: the Drive screens, where files are managed, still open every file.

---

## Nearby Share

Send files straight from one device in the house to another, from the web app, the
Android phone app, the iOS app or the Mac app. Pick **Send** or **Receive**, tap the
receiver, and once they accept, add as many files as you like. Files go directly
between the two devices; the hub only introduces them, and if no direct link forms it
passes 1 MiB pieces through memory (slower). Nothing is stored on the hub, and it
works whether or not the Home Drive is set up.

It works on the home Wi-Fi only. Guests without an account can open
`http://<hub>/share` in a browser and type a name; they show up as `<name> (guest)`
and can't take the name of anyone in the house.

On the web: signed-in users open **Nearby Share** from the Sleek home tile or the
Nebula dock; everyone else opens `/share`. Pick Send or Receive. A browser receiver
keeps each file in memory and saves it when it finishes (a file over 2 GB asks first).

nginx: in the location that proxies `/api/share/`, turn buffering off so relay pieces
are never written to disk:

```
proxy_request_buffering off;
proxy_buffering off;
client_body_buffer_size 1m;
```

Run the app as a single process (not pm2 cluster mode): who is around is kept in memory.

---

## Troubleshooting

- **Device shows "Searching network…":** the app couldn't hear the device's
  discovery broadcast (commonly blocked by mesh routers / band-steering /
  "AP isolation" / guest networks), so it's **automatically scanning** the LAN
  to find it by direct TCP. It heals itself within ~30–60s, then shows
  "On network". No action needed.
  - You can force it immediately with **Settings → Scan LAN for devices**.
  - For permanence, set **DHCP reservations** in your router so device IPs never
    change (then no scanning is ever needed).
  - Make sure this computer is on the **same Wi-Fi** as the devices (2.4 GHz).
- **Sync: "subscription expired" / permission denied:** renew IoT Core in the
  Tuya console; check the region matches.
- **Sync returns 0 devices:** link your SmartLife account (prerequisite 2).
- **Start onboarding over:** delete `data/config.json` (or the whole `data/`).
