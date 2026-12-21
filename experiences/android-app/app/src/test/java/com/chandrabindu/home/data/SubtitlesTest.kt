package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SubtitlesTest {
    private fun e(path: String) = DriveEntry(path, path.substringAfterLast('/'), path.substringBeforeLast('/', ""), "", kindOf(path, false), 1, 0)

    @Test fun matchesSidecarsByNameWhenTheFolderHasSeveralVideos() {
        val folder = listOf("M/Movie.mkv", "M/Other.mkv", "M/Movie.srt", "M/Movie.en.srt", "M/Movie.EN.forced.srt", "M/Movie 2.srt", "M/Movie.hi.vtt", "M/Other.srt", "M/Movie.notes.txt").map(::e)
        val found = Subtitles.sidecars("Movie.mkv", folder)
        assertEquals(listOf("M/Movie.srt", "M/Movie.en.srt", "M/Movie.EN.forced.srt", "M/Movie.hi.vtt"), found.map { it.path })
    }

    @Test fun theOnlyVideoInAFolderGetsEverySubtitle() {
        val folder = listOf(
            "M/David Lynch.png", "M/Jolly Roger.png", "M/Mulholland.Drive.2001.Criterion.1080p.BluRay.x264-Console.mkv",
            "M/Mulholland.Drive.2001.REPACK.720p.BluRay.EngHi.srt", "M/Poster.png",
        ).map(::e)
        val s = Subtitles.sidecars("Mulholland.Drive.2001.Criterion.1080p.BluRay.x264-Console.mkv", folder).single()
        assertEquals("M/Mulholland.Drive.2001.REPACK.720p.BluRay.EngHi.srt", s.path)
        assertEquals("English (SDH)", s.label)
        assertEquals("en", s.lang)
        assertEquals("Subs", Subtitles.sidecars("Film.mkv", listOf(e("Film.mkv"), e("Subs.srt"))).single().label)
    }

    @Test fun severalVideosMatchOnTitleAndYear() {
        val folder = listOf(
            "Dune.1984.Extended.mkv", "Dune.2021.2160p.mkv", "Dune.1984.720p.eng.srt", "Dune.2021.WEB.spa.srt", "Dune.srt", "Dune.eng.srt",
        ).map(::e)
        assertEquals(listOf("Dune.1984.720p.eng.srt"), Subtitles.sidecars("Dune.1984.Extended.mkv", folder).map { it.path })
        assertEquals(listOf("Dune.2021.WEB.spa.srt"), Subtitles.sidecars("Dune.2021.2160p.mkv", folder).map { it.path })
        assertEquals("Spanish", Subtitles.sidecars("Dune.2021.2160p.mkv", folder).single().label)
    }

    @Test fun labelsFromTheLanguageTag() {
        val folder = listOf("Movie.mkv", "Other.mkv", "Movie.srt", "Movie.hi.srt", "Movie.EN.forced.srt", "Movie.sdh.srt", "Movie.xq.srt", "Movie.eng.hi.srt").map(::e)
        val s = Subtitles.sidecars("Movie.mkv", folder)
        assertEquals(listOf("Movie", "Hindi", "English (forced)", "Movie.sdh", "Movie.xq", "English (SDH)"), s.map { it.label })
        assertEquals(listOf(null, "hi", "en", null, null, "en"), s.map { it.lang })
    }

    @Test fun hindiAloneIsHindi() = assertEquals("Hindi", Subtitles.sidecars("Movie.mkv", listOf(e("Movie.mkv"), e("Movie.hi.srt"))).single().label)

    @Test fun threeLetterCodesAndNames() {
        assertEquals("English", Subtitles.sidecars("A.mp4", listOf(e("A.mp4"), e("A.eng.srt"))).single().label)
        assertEquals("French", Subtitles.sidecars("A.mp4", listOf(e("A.mp4"), e("A French.srt"))).single().label)
    }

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
