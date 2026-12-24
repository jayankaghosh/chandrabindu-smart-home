package com.chandrabindu.home.data

import org.json.JSONObject

/** One episode of a [Series]. [title] and [description] are from series.json; without a title it shows as "Episode N". */
data class Episode(val season: Int, val number: Int, val title: String?, val entry: DriveEntry, val description: String? = null) {
    val label: String get() = title ?: "Episode $number"

    /** "S1 E2", or "Special 2" in season 0. */
    val code: String get() = if (season == 0) "Special $number" else "S$season E$number"

    /** "Season 1, episode 2", or "Special 2". */
    val long: String get() = if (season == 0) "Special $number" else "Season $season, episode $number"
}

/**
 * A TV series on the drive: [folder] holds it (and its series.json, if any); [episodes] are in watching order.
 * [id] tells apart shows loose in one folder; progress and focus are kept by it.
 */
data class Series(val folder: String, val title: String, val episodes: List<Episode>, val id: String = folder, val description: String? = null) {
    val seasons: List<Int> get() = episodes.map { it.season }.distinct()
    fun season(n: Int): List<Episode> = episodes.filter { it.season == n }
    val entries: List<DriveEntry> get() = episodes.map { it.entry }

    /** The episode and position Resume plays: the last one where it was left, or the next from its start once finished. */
    fun resume(p: SeriesProgress?): Pair<Episode, Long>? {
        val i = p?.let { episodes.indexOfFirst { e -> e.entry.path == it.path } }?.takeIf { it >= 0 } ?: return null
        return if (p.finished) episodes.getOrNull(i + 1)?.let { it to 0L } else episodes[i] to p.pos
    }

    /** The series screen's main button: "Resume S1 E2, 12:31", "Play S1 E3" from its start, or "Play". */
    fun playLabel(p: SeriesProgress?): String =
        resume(p)?.let { (ep, at) -> if (at > 0) "Resume ${ep.code}, ${Resume.clock(at)}" else "Play ${ep.code}" } ?: "Play"

    companion object {
        /** Season 0 holds the specials. */
        fun seasonLabel(season: Int) = if (season == 0) "Specials" else "Season $season"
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

        /** Of [series], the ones this person has something to resume in ([saved] is the prefs), most recently watched first. */
        fun inProgress(saved: Map<String, *>, hubId: String?, username: String?, series: List<Series>): List<Pair<Series, SeriesProgress>> =
            series.mapNotNull { s ->
                val p = parse(saved[key(hubId, username, s.id)] as? String) ?: return@mapNotNull null
                if (s.resume(p) == null) null else s to p
            }.sortedByDescending { it.second.at }
    }
}

/** Finds series among the drive's videos: from a series.json, else from S01E02-style file names. */
object SeriesFinder {
    /** series.json is read only up to this; a bigger one fails to parse and is ignored. */
    const val MAX_BYTES = 256 * 1024

    fun isSeriesFile(name: String) = name.equals("series.json", ignoreCase = true)
    fun isFilmFile(name: String) = name.equals("film.json", ignoreCase = true)

    /** The files that tell the TV about the videos: read by it, never shown as documents. */
    fun isInfoFile(name: String) = isSeriesFile(name) || isFilmFile(name)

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
    private fun sorted(episodes: List<Episode>) =
        episodes.sortedWith(compareBy({ if (it.season == 0) Int.MAX_VALUE else it.season }, { it.number }, { it.entry.path }))

    /**
     * The series in a series.json at [jsonPath]. Files are relative to its folder; ones not in [videos]
     * (gone, or not visible to this person) are skipped. Null when it can't be parsed or lists nothing playable.
     */
    fun parse(text: String?, jsonPath: String, videos: Map<String, DriveEntry>): Series? {
        val o = json(text) ?: return null
        val folder = jsonPath.substringBeforeLast('/', "")
        val seasons = o.optJSONArray("seasons") ?: return null
        val episodes = (0 until seasons.length()).flatMap { i ->
            val s = seasons.optJSONObject(i) ?: return@flatMap emptyList()
            val n = s.optInt("season", -1).takeIf { it >= 0 } ?: return@flatMap emptyList()
            val list = s.optJSONArray("episodes") ?: return@flatMap emptyList()
            (0 until list.length()).mapNotNull { j ->
                val e = list.optJSONObject(j) ?: return@mapNotNull null
                val num = e.optInt("episode", -1).takeIf { it >= 0 } ?: return@mapNotNull null
                val entry = videos[pathIn(folder, e.optString("file"))] ?: return@mapNotNull null
                Episode(n, num, str(e, "title"), entry, str(e, "description"))
            }
        }
        if (episodes.isEmpty()) return null
        return Series(folder, str(o, "title") ?: folderTitle(folder), sorted(episodes), description = str(o, "description"))
    }

    /** film.json, {"films": [{"file", "description"}]}: each film's description by its path. Empty when it can't be parsed. */
    fun films(text: String?, jsonPath: String): Map<String, String> {
        val films = json(text)?.optJSONArray("films") ?: return emptyMap()
        return (0 until films.length()).mapNotNull { i ->
            val f = films.optJSONObject(i) ?: return@mapNotNull null
            (pathIn(jsonPath.substringBeforeLast('/', ""), f.optString("file")) ?: return@mapNotNull null) to (str(f, "description") ?: return@mapNotNull null)
        }.toMap()
    }

    private fun json(text: String?): JSONObject? = try { text?.let { JSONObject(it.removePrefix("\uFEFF")) } } catch (_: Exception) { null }

    /** The path of [file], given relative to [folder]. Relative only: null for anything outside it. */
    private fun pathIn(folder: String, file: String): String? {
        val parts = file.split('/').filter { it.isNotEmpty() && it != "." }
        if (parts.isEmpty() || file.startsWith("/") || ".." in parts) return null
        return (listOf(folder).filter { it.isNotEmpty() } + parts).joinToString("/")
    }

    private fun str(o: JSONObject, name: String) = (o.opt(name) as? String)?.trim()?.ifEmpty { null }

    /**
     * [fromJson] first, then a series for every two or more episode-named videos of one show: under
     * a "Season 1" style folder the show is the folder above it; loose in a folder, each show name
     * before the episode token is its own series. A folder with a series.json is never grouped by name.
     */
    fun detect(videos: List<DriveEntry>, fromJson: List<Series>): List<Series> {
        fun under(path: String, folder: String) = folder.isEmpty() || path.startsWith("$folder/")
        val byName = videos.filter { v -> fromJson.none { under(v.path, it.folder) } }.mapNotNull { v ->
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
        return fromJson + byName.sortedBy { it.title.lowercase() }
    }

    /** [videos] that aren't an episode of any of [series]: these stay as single cards. */
    fun plain(videos: List<DriveEntry>, series: List<Series>): List<DriveEntry> {
        val taken = series.flatMap { s -> s.episodes.map { it.entry.path } }.toSet()
        return videos.filterNot { it.path in taken }
    }
}
