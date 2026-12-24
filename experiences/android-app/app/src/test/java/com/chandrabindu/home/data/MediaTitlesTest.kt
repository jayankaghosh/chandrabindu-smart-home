package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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
        assertEquals("Mulholland Drive (2001)", MediaTitles.cleanTitle("Mulholland.Drive.2001.Criterion.1080p.BluRay.x264-Console.mkv"))
    }

    @Test fun twoYearsUseTheOneBeforeTheReleaseTags() {
        assertEquals("Blade Runner 2049 (2017)", MediaTitles.cleanTitle("Blade.Runner.2049.2017.mkv"))
        assertEquals("Blade Runner 2049 (2017)", MediaTitles.cleanTitle("Blade.Runner.2049.2017.1080p.BluRay.x265.mkv"))
        assertEquals("2001 A Space Odyssey (1968)", MediaTitles.cleanTitle("2001.A.Space.Odyssey.1968.mkv"))
    }

    @Test fun postersAndBackdropsFromTheFolder() {
        val folder = listOf("M/David Lynch.png", "M/Jolly Roger.png", "M/Film.2001.mkv", "M/Poster.png").map { e(it, kindOf(it, false)) }
        val art = MediaTitles.artwork("Film.2001.mkv", folder)
        assertEquals("M/Poster.png", art.poster?.path)
        assertEquals("M/Poster.png", art.backdrop?.path) // no fanart: the poster stands in

        val both = listOf("a.mkv", "b.mkv", "folder.JPG", "FanArt.webp", "notes.png").map { e(it, kindOf(it, false)) }
        assertEquals("folder.JPG", MediaTitles.artwork("a.mkv", both).poster?.path)
        assertEquals("FanArt.webp", MediaTitles.artwork("b.mkv", both).backdrop?.path)

        assertNull(MediaTitles.artwork("a.mkv", listOf(e("a.mkv"), e("photo.jpg", DriveKind.IMAGE))).poster)
    }

    @Test fun aVideosOwnPosterBeatsTheSharedOne() {
        val folder = listOf("a.mkv", "b.mkv", "poster.png", "b-poster.jpg", "b-fanart.jpeg", "background.png").map { e(it, kindOf(it, false)) }
        assertEquals("poster.png", MediaTitles.artwork("a.mkv", folder).poster?.path)
        assertEquals("background.png", MediaTitles.artwork("a.mkv", folder).backdrop?.path)
        assertEquals("b-poster.jpg", MediaTitles.artwork("b.mkv", folder).poster?.path)
        assertEquals("b-fanart.jpeg", MediaTitles.artwork("b.mkv", folder).backdrop?.path)
    }

    @Test fun artworkIsHiddenFromPhotos() {
        assertTrue(MediaTitles.isArtwork("Poster.png"))
        assertTrue(MediaTitles.isArtwork("cover.jpeg"))
        assertTrue(MediaTitles.isArtwork("Film-fanart.webp"))
        assertTrue(MediaTitles.isArtwork("Film-Poster.JPG"))
        assertFalse(MediaTitles.isArtwork("David Lynch.png"))
        assertFalse(MediaTitles.isArtwork("poster.mkv"))
        assertFalse(MediaTitles.isArtwork("Posters of 1999.jpg"))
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
        assertEquals(listOf("b.mkv", "a.mkv"), MediaTitles.continueWatching(saved, videos, emptyList()).map { it.id })
    }

    @Test fun olderSavedPositionsWithoutATimeComeLast() {
        val videos = listOf(e("a.mkv"), e("b.mkv"))
        val saved = mapOf("a.mkv" to "60000:600000", "b.mkv" to "60000:600000:5")
        assertEquals(listOf("b.mkv", "a.mkv"), MediaTitles.continueWatching(saved, videos, emptyList()).map { it.id })
    }

    @Test fun filmsAndSeriesContinueInTheOrderTheyWereWatched() {
        val lost = Series("tv/Lost", "Lost", listOf(Episode(1, 1, null, e("tv/Lost/1.mkv"))))
        val saved = mapOf("a.mkv" to "60000:600000:100", "b.mkv" to "60000:600000:300")
        fun row(at: Long) = MediaTitles.continueWatching(saved, listOf(e("a.mkv"), e("b.mkv")), listOf(lost to SeriesProgress("tv/Lost/1.mkv", 60_000, 600_000, at))).map { it.id }
        assertEquals(listOf("tv/Lost", "b.mkv", "a.mkv"), row(500))
        assertEquals(listOf("b.mkv", "tv/Lost", "a.mkv"), row(200))
    }
}
