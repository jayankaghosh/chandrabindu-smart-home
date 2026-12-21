package com.chandrabindu.home.data

/** Titles and rows for the TV's Library and Theatre. */
object MediaTitles {
    private val YEAR = Regex("(19|20)\\d\\d")
    private val RES = Regex("\\d{3,4}p")
    private val JUNK = setOf(
        "4k", "uhd", "hdr", "x264", "x265", "h264", "h265", "hevc", "avc", "bluray", "brrip", "bdrip", "webrip", "web", "web-dl",
        "webdl", "hdrip", "dvdrip", "hdtv", "aac", "ac3", "dts", "remux", "proper", "repack", "extended", "10bit",
    )

    /** "The.Movie.2019.1080p.mkv" -> "The Movie (2019)": no extension, brackets or release tags. */
    fun cleanTitle(name: String): String {
        val base = name.lastIndexOf('.').takeIf { it > 0 }?.let { name.substring(0, it) } ?: name
        val tokens = base.replace(Regex("\\[[^]]*]"), " ").split(Regex("[\\s._()]+")).filter { it.isNotEmpty() }
        val title = mutableListOf<String>()
        for ((i, t) in tokens.withIndex()) {
            if (i > 0 && YEAR.matches(t)) return "${title.joinToString(" ")} ($t)"
            if (i > 0 && (RES.matches(t.lowercase()) || t.lowercase() in JUNK)) break
            title += t
        }
        return title.joinToString(" ").ifEmpty { base }
    }

    /** "joy/Movies/a.mkv" -> "joy"; files at the top have none. */
    fun topFolder(path: String): String? = path.substringBefore('/', "").ifEmpty { null }

    /** One row per top-level folder, folders by name, each keeping the given order. */
    fun byTopFolder(entries: List<DriveEntry>): List<Pair<String, List<DriveEntry>>> =
        entries.groupBy { topFolder(it.path) }.filterKeys { it != null }.map { it.key!! to it.value }.sortedBy { it.first.lowercase() }

    /** The next entry of the same kind after [path] in [row], or null at the end. */
    fun nextInRow(row: List<DriveEntry>, path: String): DriveEntry? {
        val i = row.indexOfFirst { it.path == path }
        if (i < 0) return null
        return row.drop(i + 1).firstOrNull { it.kind == row[i].kind }
    }

    /** Videos with a saved place worth offering, the most recently watched first. Gone files drop out. */
    fun continueWatching(saved: Map<String, *>, videos: List<DriveEntry>): List<DriveEntry> =
        videos.mapNotNull { v ->
            val s = saved[v.path] as? String ?: return@mapNotNull null
            val (pos, dur) = Resume.parse(s) ?: return@mapNotNull null
            if (Resume.shouldOffer(pos, dur)) v to Resume.watchedAt(s) else null
        }.sortedByDescending { it.second }.map { it.first }
}
