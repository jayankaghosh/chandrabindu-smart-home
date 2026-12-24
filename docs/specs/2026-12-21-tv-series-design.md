# TV series: design

## Intent

A TV series on the hub's Drive is many video files. On the Fire TV they should show as one
title with a season picker and an episode list, and the TV should remember which episode was
watched last and how far in, so the next time the series opens it carries on from there.

## Where

Fire TV only, in the Drive side (Library and Theatre). The phone apps and the web keep showing
plain folders and files.

## How a series is found

1. **`series.json` in a folder (wins when present).**

   ```json
   {
     "title": "Lost",
     "seasons": [
       { "season": 1, "episodes": [
         { "episode": 1, "file": "Season 1/Lost.S01E01.mkv", "title": "Pilot, Part 1" },
         { "episode": 2, "file": "Season 1/Lost.S01E02.mkv" }
       ]},
       { "season": 2, "episodes": [ { "episode": 1, "file": "Season 2/Lost.S02E01.mkv" } ] }
     ]
   }
   ```

   - `file` is relative to the folder holding `series.json`. `title` (series) defaults to the
     folder name; an episode's `title` is optional and shows as "Episode 2" when missing.
   - Added later: an optional `description` for the series and for each episode.
   - Entries whose file isn't on the drive (or isn't visible to the signed-in person) are
     skipped. Seasons and episodes are sorted by their numbers.
   - A file that can't be read or parsed is ignored and the folder falls back to step 2.

2. **Automatic, from file names.** Videos in a folder and its subfolders whose names carry a
   season and episode (`S01E02`, `s1e2`, `1x02`, case-insensitive) form one series named
   after that folder (cleaned like other titles). Only a folder with at least two such videos
   becomes a series. Files loose in a folder (not under a "Season N" style subfolder) are
   grouped per show name before the season/episode token, so two shows in one folder are two
   series, each titled from its show name.

Videos that belong to a series no longer appear one by one in Library or Theatre rows; the
series card replaces them.

## On the TV

- **Series card:** one card per series, using the folder's poster/backdrop the same way movies
  do today (poster/folder/cover, backdrop/fanart/background).
- **Series screen:** the title, a **Season** picker (Season 1, Season 2, ...) and the
  **episode list** for the chosen season (number and title). A **Resume** button at the top
  when there is saved progress ("Resume S2 E4, 12:31"), else **Play** (the first episode).
  Picking an episode plays it. D-pad focus starts on Resume/Play.
- **Next episode:** when an episode finishes, a "Next episode" prompt with a short countdown
  plays the next one (across seasons). Back cancels it.

## Remembering progress

- Per signed-in user and per series (keyed by hub id, username and the series folder path, plus the show name for loose shows),
  saved on the TV itself: the last episode's path and the playback position, updated every
  few seconds while playing and on stop.
- An episode watched past 95% counts as finished: Resume then points at the next episode from
  its start (or nothing, after the last one).
- The episode list marks the last-watched episode and shows a small progress bar on it.
- Not synced between devices.

## Non-goals

Phone and web grouping; episode descriptions or stills; online metadata lookups; resume for
films.
