package com.chandrabindu.home.data

/** File names as titles, and which pictures are artwork. */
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

    /** The library's title, else the cleaned file name. */
    fun titleOf(e: DriveEntry): String = e.title ?: cleanTitle(e.name)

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

    /** poster.png, fanart.jpg, "Movie-poster.jpg" and the like: shown as artwork, kept off the Photos page and search. */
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

    /** The next entry of the same kind after [path] in [row], or null at the end. */
    fun nextInRow(row: List<DriveEntry>, path: String): DriveEntry? {
        val i = row.indexOfFirst { it.path == path }
        if (i < 0) return null
        return row.drop(i + 1).firstOrNull { it.kind == row[i].kind }
    }
}
