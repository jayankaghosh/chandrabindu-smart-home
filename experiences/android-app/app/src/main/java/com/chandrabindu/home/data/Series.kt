package com.chandrabindu.home.data

import org.json.JSONObject

/** One episode of a [Series]. [title] is from series.json; without one it shows as "Episode N". */
data class Episode(val season: Int, val number: Int, val title: String?, val entry: DriveEntry) {
    val label: String get() = title ?: "Episode $number"

    /** "S1 E2". */
    val code: String get() = "S$season E$number"
}

/** A TV series on the drive: [folder] holds it (and its series.json, if any); [episodes] are in watching order. */
data class Series(val folder: String, val title: String, val episodes: List<Episode>) {
    val seasons: List<Int> get() = episodes.map { it.season }.distinct()
    fun season(n: Int): List<Episode> = episodes.filter { it.season == n }
    val entries: List<DriveEntry> get() = episodes.map { it.entry }

    /** The episode and position Resume plays: the last one where it was left, or the next from its start once finished. */
    fun resume(p: SeriesProgress?): Pair<Episode, Long>? {
        val i = p?.let { episodes.indexOfFirst { e -> e.entry.path == it.path } }?.takeIf { it >= 0 } ?: return null
        return if (p.finished) episodes.getOrNull(i + 1)?.let { it to 0L } else episodes[i] to p.pos
    }
}

/** Where a series was left on this TV: the last episode's path and position, kept per hub, user and series folder. */
data class SeriesProgress(val path: String, val pos: Long, val dur: Long, val at: Long) {
    /** Watched past 95 %: counts as done. */
    val finished: Boolean get() = dur > 0 && pos >= dur * 0.95

    // The path goes last, so a colon in it survives.
    fun format() = "$pos:$dur:$at:$path"

    companion object {
        const val PREFS = "tv-series"

        fun key(hubId: String?, username: String?, folder: String) = "${hubId.orEmpty()}|${username.orEmpty()}|$folder"

        fun parse(s: String?): SeriesProgress? {
            val p = s?.split(':', limit = 4)?.takeIf { it.size == 4 && it[3].isNotEmpty() } ?: return null
            return SeriesProgress(p[3], p[0].toLongOrNull() ?: return null, p[1].toLongOrNull() ?: return null, p[2].toLongOrNull() ?: return null)
        }
    }
}

/** Finds series among the drive's videos: from a series.json, else from S01E02-style file names. */
object SeriesFinder {
    /** series.json is read only up to this; a bigger one fails to parse and is ignored. */
    const val MAX_BYTES = 256 * 1024

    fun isSeriesFile(name: String) = name.equals("series.json", ignoreCase = true)

    private val SXE = Regex("(?i)(?<![a-z0-9])s(\\d{1,2})[ ._-]?e(\\d{1,3})(?!\\d)")
    private val NXN = Regex("(?i)(?<![a-z0-9])(\\d{1,2})x(\\d{2,3})(?!\\d)")
    private val SEASON_DIR = Regex("(?i)(season|series|s)[ ._-]*\\d{1,2}|specials")

    /** (season, episode) from "S01E02", "s1e2" or "1x02" in a file name. */
    fun episodeOf(name: String): Pair<Int, Int>? =
        (SXE.find(name) ?: NXN.find(name))?.let { it.groupValues[1].toInt() to it.groupValues[2].toInt() }

    // The trailing dot stops cleanTitle taking ".US" or ".2005" for an extension.
    private fun folderTitle(folder: String) = MediaTitles.cleanTitle(folder.substringAfterLast('/') + ".")

    private fun sorted(episodes: List<Episode>) = episodes.sortedWith(compareBy({ it.season }, { it.number }, { it.entry.path }))

    /**
     * The series in a series.json at [jsonPath]. Files are relative to its folder; ones not in [videos]
     * (gone, or not visible to this person) are skipped. Null when it can't be parsed or lists nothing playable.
     */
    fun parse(text: String?, jsonPath: String, videos: Map<String, DriveEntry>): Series? {
        val o = try { JSONObject(text ?: return null) } catch (_: Exception) { return null }
        val folder = jsonPath.substringBeforeLast('/', "")
        val seasons = o.optJSONArray("seasons") ?: return null
        val episodes = (0 until seasons.length()).flatMap { i ->
            val s = seasons.optJSONObject(i) ?: return@flatMap emptyList()
            val n = s.optInt("season", -1).takeIf { it >= 0 } ?: return@flatMap emptyList()
            val list = s.optJSONArray("episodes") ?: return@flatMap emptyList()
            (0 until list.length()).mapNotNull { j ->
                val e = list.optJSONObject(j) ?: return@mapNotNull null
                val num = e.optInt("episode", -1).takeIf { it >= 0 } ?: return@mapNotNull null
                val parts = e.optString("file").split('/').filter { it.isNotEmpty() && it != "." }
                // Relative only: nothing outside the series folder.
                if (parts.isEmpty() || e.optString("file").startsWith("/") || ".." in parts) return@mapNotNull null
                val path = (listOf(folder).filter { it.isNotEmpty() } + parts).joinToString("/")
                val entry = videos[path] ?: return@mapNotNull null
                Episode(n, num, e.optString("title").trim().ifEmpty { null }, entry)
            }
        }
        if (episodes.isEmpty()) return null
        return Series(folder, o.optString("title").trim().ifEmpty { folderTitle(folder) }, sorted(episodes))
    }

    /**
     * [fromJson] first, then one series per folder holding two or more episode-named videos (a
     * "Season 1" folder counts toward the show folder above it). A folder with a series.json is
     * never grouped by name.
     */
    fun detect(videos: List<DriveEntry>, fromJson: List<Series>): List<Series> {
        fun under(path: String, folder: String) = folder.isEmpty() || path.startsWith("$folder/")
        val byName = videos.filter { v -> fromJson.none { under(v.path, it.folder) } }.mapNotNull { v ->
            val (s, e) = episodeOf(v.name) ?: return@mapNotNull null
            val parent = v.path.substringBeforeLast('/', "")
            val show = if (SEASON_DIR.matches(parent.substringAfterLast('/'))) parent.substringBeforeLast('/', "") else parent
            show to Episode(s, e, null, v)
        }.groupBy({ it.first }, { it.second }).filterValues { it.size >= 2 }
            .map { (folder, eps) -> Series(folder, folderTitle(folder), sorted(eps)) }
        return fromJson + byName.sortedBy { it.title.lowercase() }
    }

    /** [videos] that aren't an episode of any of [series]: these stay as single cards. */
    fun plain(videos: List<DriveEntry>, series: List<Series>): List<DriveEntry> {
        val taken = series.flatMap { s -> s.episodes.map { it.entry.path } }.toSet()
        return videos.filterNot { it.path in taken }
    }
}
