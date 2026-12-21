package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MediaTitlesTest {
    private fun e(path: String, kind: DriveKind = DriveKind.VIDEO, mtime: Long = 0) =
        DriveEntry(path, path.substringAfterLast('/'), path.substringBeforeLast('/', ""), "", kind, 1, mtime)

    @Test fun cleansReleaseNames() {
        assertEquals("The Movie (2019)", MediaTitles.cleanTitle("The.Movie.2019.1080p.mkv"))
        assertEquals("Some Film (2004)", MediaTitles.cleanTitle("Some_Film_(2004)_[x264].mp4"))
        assertEquals("Holiday", MediaTitles.cleanTitle("Holiday.720p.WEBRip.mkv"))
        assertEquals("Birthday party", MediaTitles.cleanTitle("Birthday party.mov"))
        assertEquals("Song - Artist", MediaTitles.cleanTitle("Song - Artist.mp3"))
    }

    @Test fun keepsTheNameWhenCleaningLeavesNothing() {
        assertEquals("1080p", MediaTitles.cleanTitle("1080p.mkv"))
        assertEquals("2019", MediaTitles.cleanTitle("2019.mp4"))
    }

    @Test fun groupsByTopFolderSortedByName() {
        val rows = MediaTitles.byTopFolder(listOf(e("joy/a.mkv"), e("Movies/b.mkv"), e("loose.mkv"), e("joy/x/c.mkv")))
        assertEquals(listOf("joy", "Movies"), rows.map { it.first })
        assertEquals(listOf("joy/a.mkv", "joy/x/c.mkv"), rows[0].second.map { it.path })
    }

    @Test fun nextInRowIsTheNextOfTheSameKind() {
        val row = listOf(e("a.mkv"), e("b.jpg", DriveKind.IMAGE), e("c.mkv"))
        assertEquals("c.mkv", MediaTitles.nextInRow(row, "a.mkv")?.path)
        assertNull(MediaTitles.nextInRow(row, "c.mkv"))
        assertNull(MediaTitles.nextInRow(row, "gone.mkv"))
    }

    @Test fun continueWatchingIsNewestWatchedFirstAndDropsMissingOnes() {
        val videos = listOf(e("a.mkv"), e("b.mkv"), e("c.mkv"))
        val saved = mapOf(
            "a.mkv" to "60000:600000:100",
            "b.mkv" to "60000:600000:300",
            "c.mkv" to "1000:600000:500", // too near the start to offer
            "gone.mkv" to "60000:600000:900",
        )
        assertEquals(listOf("b.mkv", "a.mkv"), MediaTitles.continueWatching(saved, videos).map { it.path })
    }

    @Test fun olderSavedPositionsWithoutATimeComeLast() {
        val videos = listOf(e("a.mkv"), e("b.mkv"))
        val saved = mapOf("a.mkv" to "60000:600000", "b.mkv" to "60000:600000:5")
        assertEquals(listOf("b.mkv", "a.mkv"), MediaTitles.continueWatching(saved, videos).map { it.path })
    }
}
