package com.chandrabindu.home.data

/** One episode of a [Series]. [title] and [description] are from the library; without a title it shows as "Episode N". */
data class Episode(
    val season: Int, val number: Int, val title: String?, val entry: DriveEntry, val description: String? = null,
    /** Seconds in: where its story is over and only credits are left. */ val nextAt: Int? = null,
) {
    val label: String get() = title ?: "Episode $number"

    /** "S1 E2", or "Special 2" in season 0. */
    val code: String get() = if (season == 0) "Special $number" else "S$season E$number"

    /** "Season 1, episode 2", or "Special 2". */
    val long: String get() = if (season == 0) "Special $number" else "Season $season, episode $number"
}

/**
 * A TV series on the drive: [folder] holds it; [episodes] are in watching order.
 * [id] tells apart shows loose in one folder; progress and focus are kept by it.
 */
data class Series(val folder: String, val title: String, val episodes: List<Episode>, val id: String = folder, val description: String? = null,
    val year: Int? = null, val genres: List<String> = emptyList(), val keywords: List<String> = emptyList(), val found: List<String> = emptyList(), val poster: String? = null, val backdrop: String? = null,
) {
    val seasons: List<Int> get() = episodes.map { it.season }.distinct()
    fun season(n: Int): List<Episode> = episodes.filter { it.season == n }
    val entries: List<DriveEntry> get() = episodes.map { it.entry }

    /** "3 seasons, 24 episodes", or just the episodes for one season. */
    val info: String get() {
        val eps = "${episodes.size} episode${if (episodes.size == 1) "" else "s"}"
        return if (seasons.size > 1) "${seasons.size} seasons, $eps" else eps
    }

    /** The episode and position Resume plays: the last one where it was left, or the next from its start once finished. */
    fun resume(p: SeriesProgress?): Pair<Episode, Long>? {
        val i = p?.let { episodes.indexOfFirst { e -> e.entry.path == it.path } }?.takeIf { it >= 0 } ?: return null
        return if (p.finished) episodes.getOrNull(i + 1)?.let { it to 0L } else episodes[i] to p.pos
    }

    /** From here on the next episode is offered and this one counts as watched: its [Episode.nextAt], or 5 seconds before the end. */
    fun offerAt(path: String, durMs: Long): Long {
        val e = episodes.firstOrNull { it.entry.path == path }?.takeIf { durMs > 0 } ?: return Long.MAX_VALUE
        return e.nextAt?.let { it * 1000L }?.takeIf { it in 1 until durMs } ?: (durMs - 5_000).coerceAtLeast(0)
    }

    companion object {
        /** The countdown to the next episode. */
        const val UP_NEXT_SECONDS = 10

        /** Whether to offer it again at the very end after a no: only when the first time was well before it. */
        fun offersAgain(offeredMs: Long, durMs: Long) = durMs - offeredMs > UP_NEXT_SECONDS * 1000

        /** The countdown, cut short where the episode ends sooner. */
        fun countFrom(posMs: Long, durMs: Long) = ((durMs - posMs + 999) / 1000).toInt().coerceIn(1, UP_NEXT_SECONDS)

        /** Season 0 holds the specials. */
        fun seasonLabel(season: Int) = if (season == 0) "Specials" else "Season $season"
    }
}

/** Where a series was left: the last episode's path and position, kept per hub, user and series folder. */
data class SeriesProgress(val path: String, val pos: Long, val dur: Long, val at: Long) {
    /** Watched past 95 %: counts as done. */
    val finished: Boolean get() = dur > 0 && pos >= dur * 0.95

    // The path goes last, so a colon in it survives.
    fun format() = "$pos:$dur:$at:$path"

    companion object {
        const val PREFS = "tv-series"

        fun key(hubId: String?, username: String?, folder: String) = "${hubId.orEmpty()}|${username.orEmpty()}|$folder"

        /** Null without a place, or with a length of 0: forgotten ([DriveLibrary.forget]). */
        fun parse(s: String?): SeriesProgress? {
            val p = s?.split(':', limit = 4)?.takeIf { it.size == 4 && it[3].isNotEmpty() } ?: return null
            return SeriesProgress(p[3], p[0].toLongOrNull() ?: return null, p[1].toLongOrNull()?.takeIf { it > 0 } ?: return null, p[2].toLongOrNull() ?: return null)
        }

        /** Of [series], the ones with something to resume ([saved] is by series id), most recently watched first. */
        fun inProgress(saved: Map<String, String>, series: List<Series>): List<Pair<Series, SeriesProgress>> =
            series.mapNotNull { s ->
                val p = parse(saved[s.id]) ?: return@mapNotNull null
                if (s.resume(p) == null) null else s to p
            }.sortedByDescending { it.second.at }
    }
}

/** Finds series among the drive's videos from S01E02-style file names. The ones in the library come first (DriveLibrary). */
object SeriesFinder {
    private val SXE = Regex("(?i)(?<![a-z0-9])s(\\d{1,2})[ ._-]?e(\\d{1,3})(?!\\d)")
    private val NXN = Regex("(?i)(?<![a-z0-9])(\\d{1,2})x(\\d{2,3})(?!\\d)")
    private val SEASON_DIR = Regex("(?i)(season|series|s)[ ._-]*\\d{1,2}|specials")

    /** (season, episode) from "S01E02", "s1e2" or "1x02" in a file name. */
    fun episodeOf(name: String): Pair<Int, Int>? =
        (SXE.find(name) ?: NXN.find(name))?.let { it.groupValues[1].toInt() to it.groupValues[2].toInt() }

    /** The cleaned show name before the episode token ("The.Office.S01E02" gives "The Office"), or "" when there's none. */
    private fun showOf(name: String): String {
        val at = (SXE.find(name) ?: NXN.find(name))?.range?.first ?: return ""
        val before = name.substring(0, at).trimEnd(' ', '.', '_', '-')
        return if (before.isEmpty()) "" else MediaTitles.cleanTitle("$before.")
    }

    // The trailing dot stops cleanTitle taking ".US" or ".2005" for an extension.
    private fun folderTitle(folder: String) = MediaTitles.cleanTitle(folder.substringAfterLast('/') + ".")

    // Specials (season 0) go after the numbered seasons, so Play starts at season 1.
    internal fun sorted(episodes: List<Episode>) =
        episodes.sortedWith(compareBy({ if (it.season == 0) Int.MAX_VALUE else it.season }, { it.number }, { it.entry.path }))

    /**
     * [listed] (the library's) first, then a series for every two or more episode-named videos of one show: under
     * a "Season 1" style folder the show is the folder above it; loose in a folder, each show name
     * before the episode token is its own series. A listed series' folder is never grouped by name.
     */
    fun detect(videos: List<DriveEntry>, listed: List<Series>): List<Series> {
        fun under(path: String, folder: String) = folder.isEmpty() || path.startsWith("$folder/")
        val byName = videos.filter { v -> listed.none { under(v.path, it.folder) } }.mapNotNull { v ->
            val (s, e) = episodeOf(v.name) ?: return@mapNotNull null
            val parent = v.path.substringBeforeLast('/', "")
            val inSeason = SEASON_DIR.matches(parent.substringAfterLast('/'))
            val show = if (inSeason) parent.substringBeforeLast('/', "") else parent
            Triple(show, if (inSeason) "" else showOf(v.name), Episode(s, e, null, v))
        }.groupBy({ it.first to it.second.lowercase() }).filterValues { it.size >= 2 }
            .map { (k, l) ->
                val (folder, name) = k
                val eps = sorted(l.map { it.third })
                val title = l.firstOrNull { it.second.isNotEmpty() }?.second ?: folderTitle(folder)
                Series(folder, title, eps, if (name.isEmpty()) folder else "$folder|$name")
            }
        return listed + byName.sortedBy { it.title.lowercase() }
    }

    /** [videos] that aren't an episode of any of [series]: these stay as single cards. */
    fun plain(videos: List<DriveEntry>, series: List<Series>): List<DriveEntry> {
        val taken = series.flatMap { s -> s.episodes.map { it.entry.path } }.toSet()
        return videos.filterNot { it.path in taken }
    }
}
