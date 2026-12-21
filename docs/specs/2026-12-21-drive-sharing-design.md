# Home Drive: per-item sharing (design)

Follow-up to the Home Drive (PR #52). Ships as its own PR after #52 merges.

## Intent
Each person's files are private by default. The owner or the admin can make a
file or folder visible to everyone in the house. Sharing a folder shares
everything inside it.

## Rules (decided with the user, 2026-12-21)
- Things inside a person's own folder (`<username>/...`) are private by default:
  visible only to that person and to the admin.
- The owner or the admin can switch "Visible to everyone in the house" on or off
  for any file or folder inside that person's folder.
- A shared folder shares everything beneath it, including files added later.
  An item inside a shared folder can't be hidden on its own (the switch shows
  "Shared by folder <name>").
- Others get read-only access to shared items: view, stream and download. They
  never rename, move, delete or upload.
- House folders (top level, not a user's folder) stay visible to everyone, as now.
- The admin sees and manages everything.
- Shared Drive lists only what the viewer may see: house folders, plus each
  person's shared items grouped by owner (a shared item nested deep shows at its
  shared root, not the folders above it).
- Search, kind listings (the TV's Library and Theatre), thumbnails and file
  streaming apply the same rule for whoever is signed in. A hidden item answers
  404, never 403, so its existence doesn't leak.
- The share flag follows an item when it is renamed or moved inside the owner's
  folder. Deleting an item drops its flag. Moving it out to a house folder
  makes it visible like any house item.

## Approaches
1. **A sidecar store on the hub, `data/driveShares.json`** (chosen): a list of
   shared paths per owner, rewritten on share, rename, move and delete. Keeps
   the drive itself clean (no hidden files in people's folders), fits the app's
   JSON state, and is backed up with the rest of `data/`.
2. Marker files in the drive (`.shared`): survive outside copies but clutter the
   folders, show in other tools, and can be planted by anyone with disk access.
3. Extended file attributes: fast, but break on exFAT and on copies.

## What changes
- Hub: a `canSee(rel, session, users, shares)` check used by list, search, file,
  thumb and the index queries; `PUT /api/drive/share {path, shared}` (owner or
  admin, logged as DRIVE_SHARE); rename, move and delete keep the store in step.
  `list` returns `shared` and `sharedBy` per entry.
- Clients (web Sleek and Nebula, Android phone, iOS, Mac web window): a
  "Visible to everyone" switch in the item menu for the owner and admin, a small
  shared badge on items, and read-only Shared Drive. The TV only shows what the
  signed-in person may see (no switch there).
- Docs: CLAUDE.md §5 (driveShares.json) and §8, README.

## Left to the builder
Badge and switch styling per app (follow each app's Sleek look); exact JSON
shape of the store; tests for inheritance, rename and move, delete, the 404
rule, and the admin's view.
