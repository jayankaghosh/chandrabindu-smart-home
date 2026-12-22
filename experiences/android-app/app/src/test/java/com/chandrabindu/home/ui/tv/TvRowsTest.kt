package com.chandrabindu.home.ui.tv

import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Series
import org.junit.Assert.assertEquals
import org.junit.Test

class TvRowsTest {
    private fun v(path: String, mtime: Long) = DriveEntry(path, path.substringAfterLast('/'), "", "", DriveKind.VIDEO, 1, mtime)

    private val lost = Series("tv/Lost", "Lost", listOf(Episode(1, 1, null, v("tv/Lost/S01E01.mkv", 30))))
    private val a = v("a.mkv", 50)
    private val b = v("b.mkv", 20)
    private val recent = TvRowData("Recently added", "recent", MediaTitles.recentlyAdded(listOf(a, b), listOf(lost), 30))
    private val shows = TvRowData("Series", emptyList(), "series", listOf(lost))

    @Test fun aMixedRowKeepsItsOrderAndPlaysOnlyItsFiles() {
        // The place in paths is the card's place in the row, which is what restoring focus scrolls to.
        assertEquals(listOf("a.mkv", "tv/Lost", "b.mkv"), recent.paths)
        assertEquals(listOf(a, b), recent.entries)
    }

    @Test fun filesComeBeforeSeriesWhenGivenApart() =
        assertEquals(listOf("a.mkv", "tv/Lost"), TvRowData("Continue watching", listOf(a), "continue", listOf(lost)).paths)

    @Test fun thePickFollowsTheCardInItsOwnRow() {
        val rows = listOf(recent, shows)
        assertEquals(TvPick(recent, DriveCard.Show(lost)), pickIn(rows, "recent" to "tv/Lost"))
        assertEquals(TvPick(shows, DriveCard.Show(lost)), pickIn(rows, "series" to "tv/Lost"))
        assertEquals(TvPick(recent, DriveCard.File(b)), pickIn(rows, "recent" to "b.mkv"))
    }

    @Test fun thePickFallsBackToTheFirstCardWhateverItIs() {
        assertEquals(TvPick(recent, DriveCard.File(a)), pickIn(listOf(recent, shows), null))
        assertEquals(TvPick(recent, DriveCard.File(a)), pickIn(listOf(recent, shows), "continue" to "a.mkv"))
        assertEquals(TvPick(shows, DriveCard.Show(lost)), pickIn(listOf(shows), "recent" to "gone.mkv"))
    }
}
