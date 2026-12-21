package com.chandrabindu.home.data

import androidx.media3.common.MimeTypes
import java.util.Locale

/** A subtitle file next to a video: "Movie.srt", "Movie.en.srt", "Movie.EN.forced.srt". */
data class Sidecar(val path: String, val lang: String?, val label: String, val mime: String)

object Subtitles {
    private val EXTS = setOf("srt", "vtt", "ass", "ssa", "sub")
    private val LANG = Regex("[A-Za-z]{2,3}")
    private val FLAGS = setOf("forced", "sdh")

    private fun ext(name: String) = name.lastIndexOf('.').takeIf { it > 0 }?.let { name.substring(it + 1).lowercase() }
    private fun base(name: String) = name.lastIndexOf('.').takeIf { it > 0 }?.let { name.substring(0, it) } ?: name

    /** Kept off the TV's rows and search results: they belong to their video. */
    fun isSubtitle(name: String) = ext(name) in EXTS

    /** What the player needs to read it; .sub (image based) has none. */
    fun mime(name: String): String? = when (ext(name)) {
        "srt" -> MimeTypes.APPLICATION_SUBRIP
        "vtt" -> MimeTypes.TEXT_VTT
        "ass", "ssa" -> MimeTypes.TEXT_SSA
        else -> null
    }

    /** The files in [folder] that subtitle the video called [videoName], in folder order. */
    fun sidecars(videoName: String, folder: List<DriveEntry>): List<Sidecar> {
        val video = base(videoName)
        return folder.mapNotNull { f ->
            val mime = mime(f.name) ?: return@mapNotNull null
            val b = base(f.name)
            val tags = when {
                b.equals(video, ignoreCase = true) -> emptyList()
                b.length > video.length + 1 && b.startsWith("$video.", ignoreCase = true) -> b.substring(video.length + 1).split('.')
                else -> return@mapNotNull null
            }
            val flags = tags.filter { it.lowercase() in FLAGS }
            val langs = tags - flags.toSet()
            if (langs.size > 1 || langs.any { !LANG.matches(it) }) return@mapNotNull null
            val lang = langs.firstOrNull()?.lowercase()
            Sidecar(f.path, lang, label(lang, flags), mime)
        }
    }

    private fun label(lang: String?, flags: List<String>): String {
        val name = lang?.let { l -> Locale.forLanguageTag(l).getDisplayLanguage(Locale.ENGLISH).takeIf { it.isNotEmpty() && !it.equals(l, true) } ?: l } ?: "Subtitles"
        return name + flags.joinToString("") { if (it.lowercase() == "sdh") " (SDH)" else " (${it.lowercase()})" }
    }
}
