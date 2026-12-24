package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Test

class RecentlyAddedTest {
    private fun v(path: String, mtime: Long) =
        DriveEntry(path, path.substringAfterLast('/'), path.substringBeforeLast('/', ""), "", DriveKind.VIDEO, 1, mtime)

    private fun show(title: String, vararg mtimes: Long) =
        Series("tv/$title", title, mtimes.mapIndexed { i, m -> Episode(1, i + 1, null, v("tv/$title/S01E0${i + 1}.mkv", m)) })

    private fun ids(films: List<DriveEntry>, series: List<Series>, limit: Int = 30) =
        DriveLibrary.recentlyAdded(films, series, limit).map { it.id }

    @Test fun mixesFilmsAndSeriesNewestFirst() =
        assertEquals(listOf("a.mkv", "tv/Lost", "b.mkv", "tv/Old"), ids(listOf(v("a.mkv", 50), v("b.mkv", 20)), listOf(show("Old", 10), show("Lost", 30))))

    @Test fun aSeriesIsOneCardDatedByItsNewestEpisodeWhereverThatSits() =
        assertEquals(listOf("tv/Lost", "a.mkv"), ids(listOf(v("a.mkv", 50)), listOf(show("Lost", 1, 90, 2))))

    @Test fun filmsAndSeriesShareTheLimit() {
        val films = (1L..30L).map { v("f$it.mkv", it * 10) }
        val got = ids(films.reversed(), listOf(show("New", 295), show("Older", 5)))
        assertEquals(30, got.size)
        assertEquals(listOf("f30.mkv", "tv/New", "f29.mkv"), got.take(3))
        assertEquals("f2.mkv", got.last())
    }

    @Test fun tiesKeepTheGivenOrderWithFilmsFirst() =
        assertEquals(listOf("b.mkv", "a.mkv", "tv/Z", "tv/A"), ids(listOf(v("b.mkv", 5), v("a.mkv", 5)), listOf(show("Z", 5), show("A", 5))))

    @Test fun eitherSideMayBeEmpty() {
        assertEquals(listOf("tv/Lost"), ids(emptyList(), listOf(show("Lost", 1))))
        assertEquals(listOf("a.mkv"), ids(listOf(v("a.mkv", 1)), emptyList()))
        assertEquals(emptyList<String>(), ids(emptyList(), emptyList()))
    }
}
