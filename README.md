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

Each person's folder is private: only they and the admin see it. The owner or the
admin can turn on "Visible to everyone in the house" for any file or folder in it;
a shared folder shares everything inside it, including files added later. Others
can view, stream and download shared items but never change them. House folders
(top level, not a person's folder) are visible to everyone. The shared list is
kept in `data/driveShares.json` and included in backups.

Upgrading: a hub that ran the Drive before sharing has no `data/driveShares.json`,
so after this update every person's folder is private. House folders stay visible.
The owner or admin should switch on "Visible to everyone in the house" for
anything others (and the TV) should still see.

### Adding films and shows

What to put on the drive so a film or show looks and plays right on the TVs. Never
overwrite a file that is already there.

1. **Subtitles are always English**, and only English unless another language is asked for.
2. **Video.** One folder per film ("Corpse Bride (2005)"), one folder per show.
3. **Subtitles.** Check the video for English text subtitles inside it (`ffprobe`). If there
   are none, put `<video name>.en.srt` beside the video, in UTF-8. Open the file first: some
   downloads name another format `.srt`, and it has to be converted. Take out advert lines.
   Check it against that exact copy: a subtitle made for another cut or release runs
   early or late. Picture subtitles (PGS) don't show on the Vega TV, nor do subtitles
   inside a film the Vega app can't read itself (AV1), so those need the `.srt` too.
4. **Pictures.** `poster.jpg` (the card) and `fanart.jpg` (the large picture; a good frame
   from the film works, with the left side dark for the text). Leave out advert pictures.
5. **Descriptions.** One to three short sentences in your own words, about 200
   characters, with nothing given away:
   - a film: `film.json` in its folder

     ```json
     { "films": [ { "file": "The.Movie.2019.mkv", "description": "What it is about." } ] }
     ```

   - a show: `description` in its `series.json`, for the show and for each episode,
     along with the real episode titles

     ```json
     { "title": "Lost", "description": "What the show is about.",
       "seasons": [ { "season": 1, "episodes": [
         { "episode": 1, "file": "Season 1/Lost.S01E01.mkv", "title": "Pilot",
           "description": "What the episode is about." } ] } ] }
     ```

   `file` is relative to the folder of the JSON file, which may be up to 256 KB. Both
   files are hidden on the TVs.
6. **Check.** The sizes or checksums match, the JSON parses, and every `file` in it exists.
   The TV reads all this when Drive opens; the hub can take 10 minutes to notice a file
   that was copied straight onto the disk.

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
