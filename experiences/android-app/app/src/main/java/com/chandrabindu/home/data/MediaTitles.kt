package com.chandrabindu.home.data

/** One card in a TV row: a file, or a whole series. */
sealed interface DriveCard {
    /** A file's path or a series' id: what focus is given back by. */
    val id: String

    data class File(val entry: DriveEntry) : DriveCard {
        override val id get() = entry.path
    }

    data class Show(val series: Series) : DriveCard {
        override val id get() = series.id
    }
}

/** Titles and rows for the TV's Library and Theatre. */
object MediaTitles {
    private val YEAR = Regex("(19|20)\\d\\d")
    private val RES = Regex("\\d{3,4}p")
    private val JUNK = setOf(
        "4k", "uhd", "hdr", "x264", "x265", "h264", "h265", "hevc", "avc", "bluray", "brrip", "bdrip", "webrip", "web", "web-dl",
        "webdl", "hdrip", "dvdrip", "hdtv", "aac", "ac3", "dts", "remux", "proper", "repack", "extended", "10bit",
    )

    private fun isTag(t: String) = RES.matches(t.lowercase()) || t.lowercase() in JUNK

    /**
     * "The.Movie.2019.1080p.mkv" -> "The Movie (2019)": no extension, brackets or release tags.
     * With two years the release year is the last one followed only by tags ("Blade.Runner.2049.2017").
     */
    fun cleanTitle(name: String): String {
        val base = name.lastIndexOf('.').takeIf { it > 0 }?.let { name.substring(0, it) } ?: name
        val tokens = base.replace(Regex("\\[[^]]*]"), " ").split(Regex("[\\s._()]+")).filter { it.isNotEmpty() }
        val stop = tokens.indices.firstOrNull { it > 0 && isTag(tokens[it]) } ?: tokens.size
        val years = tokens.indices.filter { it in 1 until stop && YEAR.matches(tokens[it]) }
        val y = years.lastOrNull { i -> tokens.drop(i + 1).all(::isTag) } ?: years.firstOrNull()
        if (y != null) return "${tokens.take(y).joinToString(" ")} (${tokens[y]})"
        return tokens.take(stop).joinToString(" ").ifEmpty { base }
    }

    /** A video's pictures from its folder: the card poster and the hero backdrop (the poster if there's no backdrop). */
    data class Artwork(val poster: DriveEntry?, val backdrop: DriveEntry?)

    private val ART_EXTS = setOf("png", "jpg", "jpeg", "webp")
    private val POSTER = setOf("poster", "folder", "cover")
    private val BACKDROP = setOf("backdrop", "fanart", "background")

    /** The name without its extension, lower case, when it is a picture the TV can use as artwork. */
    private fun artBase(name: String): String? {
        val dot = name.lastIndexOf('.').takeIf { it > 0 } ?: return null
        if (name.substring(dot + 1).lowercase() !in ART_EXTS) return null
        return name.substring(0, dot).lowercase()
    }

    /** poster.png, fanart.jpg, "Movie-poster.jpg" and the like: shown as artwork, kept off the Photos row and search. */
    fun isArtwork(name: String): Boolean {
        val b = artBase(name) ?: return false
        return b in POSTER || b in BACKDROP || b.endsWith("-poster") || b.endsWith("-fanart")
    }

    /** A "<video>-poster" or "<video>-fanart" picture wins over the folder's shared poster.png or fanart.png. */
    fun artwork(videoName: String, folder: List<DriveEntry>): Artwork {
        val video = (videoName.lastIndexOf('.').takeIf { it > 0 }?.let { videoName.substring(0, it) } ?: videoName).lowercase()
        fun find(own: String, shared: Set<String>): DriveEntry? {
            val pics = folder.mapNotNull { f -> artBase(f.name)?.let { f to it } }
            return (pics.firstOrNull { it.second == "$video-$own" } ?: pics.firstOrNull { it.second in shared })?.first
        }
        val poster = find("poster", POSTER)
        return Artwork(poster, find("fanart", BACKDROP) ?: poster)
    }

    /** "joy/Movies/a.mkv" -> "joy"; files at the top have none. */
    fun topFolder(path: String): String? = path.substringBefore('/', "").ifEmpty { null }

    /** One row per top-level folder, folders by name, each keeping the given order. */
    fun byTopFolder(entries: List<DriveEntry>): List<Pair<String, List<DriveEntry>>> =
        entries.groupBy { topFolder(it.path) }.filterKeys { it != null }.map { it.key!! to it.value }.sortedBy { it.first.lowercase() }

    /** Films and series mixed, newest first, [limit] in all. A series is one card, as new as its newest episode. */
    fun recentlyAdded(films: List<DriveEntry>, series: List<Series>, limit: Int): List<DriveCard> =
        (films.map { DriveCard.File(it) to it.mtime } + series.map { s -> DriveCard.Show(s) to s.episodes.maxOf { it.entry.mtime } })
            .sortedByDescending { it.second }.take(limit).map { it.first }

    /** The next entry of the same kind after [path] in [row], or null at the end. */
    fun nextInRow(row: List<DriveEntry>, path: String): DriveEntry? {
        val i = row.indexOfFirst { it.path == path }
        if (i < 0) return null
        return row.drop(i + 1).firstOrNull { it.kind == row[i].kind }
    }

    /** Films with a place worth offering ([saved] by path) and series in progress together, the one watched last first. Gone files drop out. */
    fun continueWatching(saved: Map<String, String>, videos: List<DriveEntry>, started: List<Pair<Series, SeriesProgress>>): List<DriveCard> {
        val films = videos.mapNotNull { v ->
            val s = saved[v.path] ?: return@mapNotNull null
            val (pos, dur) = Resume.parse(s) ?: return@mapNotNull null
            if (Resume.shouldOffer(pos, dur)) DriveCard.File(v) to Resume.watchedAt(s) else null
        }
        return (films + started.map { (s, p) -> DriveCard.Show(s) to p.at }).sortedByDescending { it.second }.map { it.first }
    }
}
