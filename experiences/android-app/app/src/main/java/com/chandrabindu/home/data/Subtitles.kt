package com.chandrabindu.home.data

import androidx.media3.common.MimeTypes
import java.util.Locale
import java.util.MissingResourceException

/** A subtitle file next to a video: "Movie.srt", "Movie.en.srt", "Movie.2001.REPACK.EngHi.srt". */
data class Sidecar(val path: String, val lang: String?, val label: String, val mime: String)

object Subtitles {
    private val EXTS = setOf("srt", "vtt", "ass", "ssa", "sub")
    private val YEAR = Regex("(19|20)\\d\\d")
    private val SEP = Regex("[._\\- ]+")
    private val CAMEL = Regex("(?<=[a-z])(?=[A-Z])")
    private val SDH = setOf("hi", "sdh", "cc")

    /** "en", "eng", "english" and the like, each to its two-letter code. */
    private val LANGS: Map<String, String> by lazy {
        val m = HashMap<String, String>()
        for (code in Locale.getISOLanguages()) {
            val l = Locale(code)
            try { m.putIfAbsent(l.isO3Language.lowercase(), code) } catch (_: MissingResourceException) {}
            l.getDisplayLanguage(Locale.ENGLISH).lowercase().takeIf { it.isNotEmpty() && it != code }?.let { m.putIfAbsent(it, code) }
        }
        for (code in Locale.getISOLanguages()) m[code] = code
        m
    }

    private fun ext(name: String) = name.lastIndexOf('.').takeIf { it > 0 }?.let { name.substring(it + 1).lowercase() }
    private fun base(name: String) = name.lastIndexOf('.').takeIf { it > 0 }?.let { name.substring(0, it) } ?: name

    /** "Mulholland.Drive.2001.REPACK" -> [mulholland, drive, 2001]: up to the first year, or null without one. */
    private fun stem(base: String): List<String>? {
        val t = base.lowercase().split(SEP).filter { it.isNotEmpty() }
        val y = t.indices.firstOrNull { it > 0 && YEAR.matches(t[it]) } ?: return null
        return t.take(y + 1)
    }

    /** Kept off the TV's rows and search results: they belong to their video. */
    fun isSubtitle(name: String) = ext(name) in EXTS

    /** What the player needs to read it; .sub (image based) has none. */
    fun mime(name: String): String? = when (ext(name)) {
        "srt" -> MimeTypes.APPLICATION_SUBRIP
        "vtt" -> MimeTypes.TEXT_VTT
        "ass", "ssa" -> MimeTypes.TEXT_SSA
        else -> null
    }

    /**
     * The files in [folder] that subtitle the video called [videoName], in folder order. The only
     * video in a folder gets them all; with several, a subtitle needs the video's name (plus tags)
     * or the same title and year.
     */
    fun sidecars(videoName: String, folder: List<DriveEntry>): List<Sidecar> {
        val video = base(videoName)
        val alone = folder.count { it.kind == DriveKind.VIDEO } <= 1
        val videoStem = stem(video)
        return folder.mapNotNull { f ->
            val mime = mime(f.name) ?: return@mapNotNull null
            val b = base(f.name)
            val tagged = b.equals(video, ignoreCase = true) || (b.length > video.length + 1 && b.startsWith("$video.", ignoreCase = true))
            if (!alone && !tagged && (videoStem == null || stem(b) != videoStem)) return@mapNotNull null
            describe(f.path, b, if (tagged) video.length else null, mime)
        }
    }

    /** Language and flags from the name: the part after the video's name, else after the year, else all of it. */
    private fun describe(path: String, b: String, after: Int?, mime: String): Sidecar {
        val all = b.split(SEP).filter { it.isNotEmpty() }
        val rest = when {
            after != null -> b.substring(after).split(SEP).filter { it.isNotEmpty() }
            else -> all.indexOfFirst { YEAR.matches(it) }.takeIf { it > 0 }?.let { all.drop(it + 1) } ?: all
        }
        val tokens = rest.flatMap { it.split(CAMEL) }.map { it.lowercase() }
        var lang: String? = null
        var sdh = false
        for (t in tokens) {
            if (lang == null) lang = LANGS[t]?.takeIf { t.length >= 2 }
            else if (t in SDH) sdh = true
        }
        val forced = "forced" in tokens
        val label = lang?.let { l ->
            Locale(l).getDisplayLanguage(Locale.ENGLISH).ifEmpty { l } + (if (sdh || "sdh" in tokens) " (SDH)" else "") + (if (forced) " (forced)" else "")
        } ?: if (b.length > 28) b.take(27) + "…" else b
        return Sidecar(path, lang, label, mime)
    }
}
