package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SubtitlesTest {
    private fun e(path: String) = DriveEntry(path, path.substringAfterLast('/'), path.substringBeforeLast('/', ""), "", kindOf(path, false), 1, 0)

    @Test fun matchesSidecarsByName() {
        val folder = listOf("M/Movie.mkv", "M/Movie.srt", "M/Movie.en.srt", "M/Movie.EN.forced.srt", "M/Movie 2.srt", "M/Movie.hi.vtt", "M/Other.srt", "M/Movie.notes.txt").map(::e)
        val found = Subtitles.sidecars("Movie.mkv", folder)
        assertEquals(listOf("M/Movie.srt", "M/Movie.en.srt", "M/Movie.EN.forced.srt", "M/Movie.hi.vtt"), found.map { it.path })
    }

    @Test fun labelsFromTheLanguageTag() {
        val s = Subtitles.sidecars("Movie.mkv", listOf("Movie.srt", "Movie.hi.srt", "Movie.EN.forced.srt", "Movie.sdh.srt", "Movie.xq.srt").map(::e))
        assertEquals(listOf("Subtitles", "Hindi", "English (forced)", "Subtitles (SDH)", "xq"), s.map { it.label })
        assertEquals(listOf(null, "hi", "en", null, "xq"), s.map { it.lang })
    }

    @Test fun threeLetterCodes() = assertEquals("English", Subtitles.sidecars("A.mp4", listOf(e("A.eng.srt"))).single().label)

    @Test fun mimeFromExtension() {
        assertEquals("application/x-subrip", Subtitles.mime("a.SRT"))
        assertEquals("text/vtt", Subtitles.mime("a.vtt"))
        assertEquals("text/x-ssa", Subtitles.mime("a.ass"))
        assertEquals("text/x-ssa", Subtitles.mime("a.ssa"))
        assertEquals(null, Subtitles.mime("a.sub"))
    }

    @Test fun hidesSubtitleFiles() {
        assertTrue(Subtitles.isSubtitle("a.srt"))
        assertTrue(Subtitles.isSubtitle("a.SUB"))
        assertFalse(Subtitles.isSubtitle("a.mkv"))
        assertFalse(Subtitles.isSubtitle("srt"))
    }
}
