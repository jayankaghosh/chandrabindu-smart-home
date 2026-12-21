# Home Drive Sharing Implementation Plan

**Goal:** Files in a person's own folder are private by default; the owner or the admin can make a file or folder visible to everyone in the house, and a shared folder shares everything inside it.

**Architecture:** One hub module (`lib/driveShares.ts`) owns a JSON store of shared paths and a single `canSee` rule. Every read route (list, search, file, thumb) filters through it; a new `PUT /api/drive/share` flips it; rename, move and delete keep the store in step. Clients add a switch and a badge; the TV needs no UI change because the hub filters what it lists.

**Tech Stack:** Next 14 route handlers + `node:test` (hub), React/Tailwind (web Sleek + Nebula), Kotlin/Compose (Android), SwiftUI (iOS). The Mac app shows the web Drive, so it needs nothing.

**Spec:** `docs/specs/2026-12-21-drive-sharing-design.md` (and the Home Drive spec it extends).

## Global Constraints

- A hidden item answers **404 "Not found"**, never 403, on list, file, thumb, entry and share.
- Visibility: admin sees everything; the owner sees their own folder; house items (top level not a user folder) are visible to every home user; anything else is visible only if it or an ancestor is in the share store.
- Only the owner or the admin may change sharing (`PUT /api/drive/share`), only inside a user's folder, never on the user's top-level folder itself and never on house items (400 "House folders are always visible").
- An item under a shared folder cannot be unshared on its own: the share route answers 409 "Shared by folder <name>".
- Others never get write rights from sharing (`canWrite` is unchanged).
- Store: `data/driveShares.json` = `{ "shared": string[] }` (relative paths, no leading slash), written read-merge-write with a temp file + rename; included in backups (`lib/backup.ts` list).
- Log `DRIVE_SHARE` / `DRIVE_UNSHARE` with the path.
- `list` entries carry `shared: boolean` (shared itself or by an ancestor) and `sharedVia?: string` (the shared ancestor's path, when inherited).
- Copy: switch label "Visible to everyone in the house"; inherited state "Shared by folder <name>"; badge text "Shared".
- No AI traces, no em-dashes. Never stage data/, .env, keystores, .superpowers/, .claude/.

## Review Focus

1. Listing a folder the viewer can't see but that holds shared items (a breadcrumb step like `joy/Photos` above a shared `joy/Photos/Trip`): it returns only the shared roots beneath it, flattened, and 404 when there are none. Test it.
2. Search and kind listings (the TV's Theatre/Library) never return a private item, including a private file whose name matches; test with a non-admin, non-owner session.
3. Rename/move of a shared item or of a folder above a shared item rewrites every stored path under the old prefix; delete drops them. Test both.
4. A thumbnail or file request for a private path by another user is 404 even with the exact path. Test it.
5. Concurrent share writes don't lose entries (read-merge-write); a corrupt or missing store means "nothing shared", not a crash.

---

### Task 1: Hub sharing (store, rule, routes, docs)

**Files:**
- Create: `lib/driveShares.ts`, `app/api/drive/share/route.ts`, `tests/driveShares.test.mjs`
- Modify: `lib/driveIndex.ts` (search/list take a visibility filter), `app/api/drive/list/route.ts`, `app/api/drive/search/route.ts`, `app/api/drive/file/route.ts`, `app/api/drive/thumb/route.ts`, `app/api/drive/entry/route.ts` (rename/move/delete update the store), `lib/backup.ts` (include `driveShares.json`), `CLAUDE.md` (§5 data table, §8 Home Drive), `README.md` (Drive section)

**Interfaces (produces):**
- `loadShares(dataDir?: string): Set<string>`; `setShared(rel: string, on: boolean): void`; `renameShares(from: string, to: string): void`; `dropShares(prefix: string): void`
- `sharedVia(rel: string, shares: Set<string>): string | null` (the path itself or nearest shared ancestor)
- `canSee(rel: string, s: {username, role}, users: string[], shares: Set<string>): boolean`
- `visibleRootsUnder(parent: string, all: DriveEntry[], s, users, shares): DriveEntry[]` (shared roots beneath a hidden folder, flattened)
- HTTP: `PUT /api/drive/share {path, shared: boolean}` -> `{ path, shared }`; list entries gain `shared`, `sharedVia`.

- [ ] Step 1: Write failing tests in `tests/driveShares.test.mjs`: inheritance (`joy/A` shared -> `joy/A/b/c.mp4` visible to `mum`); private by default; admin sees all; house visible to all; `visibleRootsUnder("joy", ...)` returns `joy/Photos/Trip` only; rename `joy/Photos` -> `joy/Pics` rewrites to `joy/Pics/Trip`; drop on delete; unshare under a shared folder -> 409; share at `joy` itself or a house path -> 400; non-owner non-admin share -> 404; missing/corrupt store -> empty set.
- [ ] Step 2: Run `npm test`, see them fail.
- [ ] Step 3: Implement `lib/driveShares.ts` and wire every route: `list` (hidden folder with shared roots -> flattened roots, else 404; entries filtered by `canSee`, annotated), `search` (filter by `canSee`), `file` and `thumb` (404 when `!canSee`), `entry` PATCH/DELETE (rename/drop shares), the new `share` route (owner/admin, structural and house checks, 409 inherited, log).
- [ ] Step 4: `npm test`, `npx tsc --noEmit`, `npm run build` all pass (no dev server running from this checkout).
- [ ] Step 5: Docs (CLAUDE.md §5 + §8, README). Commit "Drive: private by default, share files and folders".

### Task 2: Web (Sleek + Nebula)

**Files:** Modify `components/drive/driveApi.ts` (`setShared(path, on)`, entry `shared`/`sharedVia`), `components/drive/DriveBrowser.tsx` (item menu switch for owner/admin, "Shared" badge on shared items, inherited state disabled with "Shared by folder <name>"), Nebula's Drive surface if it has its own item menu; tests in `tests/driveClient.test.mjs` for the API helper.

- [ ] Implement, `npm test` + `npx tsc --noEmit` + `npm run build`, commit "Web: share switch and badge in the Drive".

### Task 3: Android phone (+ TV check)

**Files:** Modify `data/Drive.kt` (entry fields, `setShared`), `ui/sleek/SleekDrive.kt` (menu switch, badge, inherited state), unit test for parsing + `setShared` request in `DriveUploadTest`/a new test. TV: no change unless it shows a write action somewhere; confirm it lists only what the hub returns.

- [ ] Implement, `./gradlew testDebugUnitTest lintDebug assembleDebug`, commit "Android: share switch and badge in the Drive".

### Task 4: iOS

**Files:** Modify `Model/Drive.swift` (fields), `Hub/DriveClient.swift` (`setShared`), `UI/Drive/DriveScreen.swift` (menu toggle, badge, inherited state), `State/DriveLogic.swift` (`canShare` rule: owner or admin, inside a user folder, not the top-level folder); tests in `DriveScreenTests`/`DriveTests` (StubProtocol for the PUT).

- [ ] Implement, `build-ios.sh --test`, commit "iOS: share switch and badge in the Drive".

Tasks 2, 3 and 4 depend only on Task 1's HTTP shape and touch separate folders, so they run in parallel worktrees after Task 1, then merge into one branch for one PR.
