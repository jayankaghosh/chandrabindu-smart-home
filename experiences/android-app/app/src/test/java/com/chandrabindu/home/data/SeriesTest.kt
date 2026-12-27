package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SeriesTest {
    private fun v(path: String, mtime: Long = 0) =
        DriveEntry(path, path.substringAfterLast('/'), path.substringBeforeLast('/', ""), "", DriveKind.VIDEO, 1, mtime)

    private val lost = listOf(
        "joy/Shows/Lost/Season 1/Lost.S01E01.mkv",
        "joy/Shows/Lost/Season 1/Lost.S01E02.mkv",
        "joy/Shows/Lost/Season 2/Lost.S02E01.mkv",
    ).map { v(it) }

    @Test fun findsSeasonAndEpisodeInFileNames() {
        assertEquals(1 to 2, SeriesFinder.episodeOf("Lost.S01E02.720p.mkv"))
        assertEquals(1 to 2, SeriesFinder.episodeOf("lost s1e2.mp4"))
        assertEquals(1 to 2, SeriesFinder.episodeOf("Lost 1x02 Pilot.mkv"))
        assertEquals(10 to 113, SeriesFinder.episodeOf("Show_S10E113.mkv"))
        assertNull(SeriesFinder.episodeOf("1920x1080 clip.mp4"))
        assertNull(SeriesFinder.episodeOf("The Movie (2019).mkv"))
        assertNull(SeriesFinder.episodeOf("Bless1e2.mkv"))
        assertNull(SeriesFinder.episodeOf("S01E0123"))
    }

    @Test fun groupsFromNamesUnderTheShowFolderNotTheSeasonFolder() {
        val loose = listOf(v("joy/Films/Film.2001.mkv"), v("joy/Clips/one.S01E01.mkv"))
        val found = SeriesFinder.detect(lost + loose, emptyList())
        assertEquals(1, found.size) // a single episode-named video is no series
        val s = found[0]
        assertEquals("joy/Shows/Lost", s.folder)
        assertEquals("Lost", s.title)
        assertEquals(listOf(1 to 1, 1 to 2, 2 to 1), s.episodes.map { it.season to it.number })
        assertEquals("Episode 1", s.episodes[0].label)
    }

    @Test fun folderNamesAreCleanedLikeTitles() {
        val l = listOf(v("joy/The.Office.US.2005.720p/Season 1/a.S01E01.mkv"), v("joy/The.Office.US.2005.720p/Season 1/a.S01E02.mkv"))
        assertEquals("The Office US (2005)", SeriesFinder.detect(l, emptyList())[0].title)
    }

    @Test fun theNextEpisodeIsOfferedAtItsTimeOrFiveSecondsBeforeTheEnd() {
        fun at(nextAt: Int?, dur: Long) = Series("Lost", "Lost", listOf(Episode(1, 1, null, v("a.mkv"), nextAt = nextAt))).offerAt("a.mkv", dur)
        assertEquals(listOf(95_000L, 60_000L, 45_000L, Long.MAX_VALUE), listOf(at(null, 100_000), at(60, 100_000), at(60, 50_000), at(60, 0)))
        assertEquals(listOf(10, 5, 1), listOf(Series.countFrom(60_000, 100_000), Series.countFrom(95_200, 100_000), Series.countFrom(100_000, 100_000)))
        assertEquals(listOf(true, false), listOf(Series.offersAgain(60_000, 100_000), Series.offersAgain(95_000, 100_000)))
    }

    @Test fun nextEpisodeRunsAcrossSeasons() {
        val s = SeriesFinder.detect(lost, emptyList())[0]
        assertEquals("joy/Shows/Lost/Season 2/Lost.S02E01.mkv", MediaTitles.nextInRow(s.entries, "joy/Shows/Lost/Season 1/Lost.S01E02.mkv")?.path)
        assertNull(MediaTitles.nextInRow(s.entries, "joy/Shows/Lost/Season 2/Lost.S02E01.mkv"))
    }

    @Test fun progressRoundTripsAndPicksTheResumeTarget() {
        val s = SeriesFinder.detect(lost, emptyList())[0]
        val ep2 = s.episodes[1].entry.path
        assertEquals("hub1|joy|joy/Shows/Lost", SeriesProgress.key("hub1", "joy", s.folder))

        val mid = SeriesProgress(ep2, 751_000, 2_400_000, 5)
        assertEquals(mid, SeriesProgress.parse(mid.format()))
        assertEquals(s.episodes[1] to 751_000L, s.resume(mid))

        // Past 95 %: the next episode (in the next season) from its start.
        assertEquals(s.episodes[2] to 0L, s.resume(SeriesProgress(ep2, 2_290_000, 2_400_000, 5)))
        // After the last episode there's nothing to resume.
        assertNull(s.resume(SeriesProgress(s.episodes[2].entry.path, 2_400_000, 2_400_000, 5)))
        // A file that has gone, or no progress at all.
        assertNull(s.resume(SeriesProgress("joy/gone.mkv", 10, 100, 5)))
        assertNull(s.resume(null))
        assertNull(SeriesProgress.parse("garbage"))
        assertNull(SeriesProgress.parse(null))
    }

    @Test fun aForgottenSeriesHasNoPlace() {
        assertNull(SeriesProgress.parse("0:0:5:${lost[1].path}"))
        assertNull(SeriesProgress.parse("10:-1:5:${lost[1].path}"))
        assertEquals(emptyList<Any>(), SeriesProgress.inProgress(mapOf("joy/Shows/Lost" to "0:0:5:${lost[1].path}"), SeriesFinder.detect(lost, emptyList())))
    }

    @Test fun pathsWithColonsSurviveStorage() {
        val p = SeriesProgress("joy/Shows/Star Trek: TNG/a.S01E01.mkv", 1, 2, 3)
        assertEquals(p, SeriesProgress.parse(p.format()))
        assertTrue(SeriesProgress("a", 95, 100, 0).finished)
        assertFalse(SeriesProgress("a", 94, 100, 0).finished)
        assertFalse(SeriesProgress("a", 5, 0, 0).finished)
    }

    @Test fun looseShowsInOneFolderAreSeparateSeriesWithTheirOwnProgress() {
        val l = listOf(
            "joy/Lost.S01E01.mkv", "joy/lost s01e02.mkv", "joy/Show - 1x01.mkv", "joy/Show - 1x02.mkv",
            "joy/The.Office.US.2005.S01E01.mkv", "joy/The.Office.US.2005.S01E02.mkv",
        ).map { v(it) }
        val found = SeriesFinder.detect(l, emptyList())
        assertEquals(listOf("Lost", "Show", "The Office US (2005)"), found.map { it.title })
        assertEquals(listOf(2, 2, 2), found.map { it.episodes.size })
        assertTrue(found.all { it.folder == "joy" })
        assertEquals(3, found.map { SeriesProgress.key("h", "joy", it.id) }.toSet().size)
        // Under a Season folder the show folder is the series, whatever the files are called.
        assertEquals("joy/Shows/Lost", SeriesFinder.detect(lost, emptyList())[0].id)
    }

    @Test fun seasonZeroIsCalledSpecials() {
        fun ep(season: Int) = Episode(season, 3, null, lost[0])
        assertEquals(listOf("Specials", "Season 1", "Season 10"), listOf(0, 1, 10).map { Series.seasonLabel(it) })
        assertEquals(listOf("Special 3", "S1 E3"), listOf(ep(0).code, ep(1).code))
    }

    @Test fun specialsComeAfterTheNumberedSeasons() {
        val l = listOf("joy/Lost/Specials/Lost.S00E01.mkv", "joy/Lost/Season 1/Lost.S01E01.mkv", "joy/Lost/Season 1/Lost.S01E02.mkv").map { v(it) }
        val s = SeriesFinder.detect(l, emptyList())[0]
        assertEquals(listOf(1, 0), s.seasons)
        assertEquals(1 to 1, s.episodes.first().let { it.season to it.number })
    }

    @Test fun listedFoldersAreNeverGroupedByNameAndComeFirst() {
        val listed = Series("joy/Shows/Lost", "LOST", lost.take(2).mapIndexed { i, e -> Episode(1, i + 1, null, e) })
        val rest = listOf("joy/Shows/Lost/Season 3/Lost.S03E01.mkv", "joy/Films/Film.2001.mkv").map { v(it) }
        val other = listOf("Z/Zed.S01E01.mkv", "Z/Zed.S01E02.mkv", "A/Able.S01E01.mkv", "A/Able.S01E02.mkv").map { v(it) }
        val all = SeriesFinder.detect(lost + rest + other, listOf(listed))
        assertEquals(listOf("LOST", "Able", "Zed"), all.map { it.title })
        assertEquals(2, all[0].episodes.size)
        assertEquals(listOf(lost[2]) + rest, SeriesFinder.plain(lost + rest + other, all))
    }

    @Test fun infoNamesSeasonsOnlyWhenThereAreSeveral() {
        val s = SeriesFinder.detect(lost, emptyList())[0]
        assertEquals("2 seasons, 3 episodes", s.info)
        assertEquals("1 episode", s.copy(episodes = s.episodes.take(1)).info)
    }

    @Test fun inProgressSeriesAreListedMostRecentFirst() {
        fun show(id: String) = SeriesFinder.detect(lost, emptyList())[0].copy(id = id)
        fun at(i: Int, pos: Long, at: Long) = SeriesProgress(lost[i].path, pos, 100, at).format()
        // "done" has nothing after its last episode; "next" carries on with the one after.
        val saved = mapOf("a" to at(0, 10, 1), "next" to at(0, 100, 2), "done" to at(2, 100, 3), "gone" to at(0, 10, 9))
        val list = SeriesProgress.inProgress(saved, listOf("a", "next", "done", "never").map(::show))
        assertEquals(listOf("next", "a"), list.map { it.first.id })
        assertEquals(10L, list[1].second.pos)
    }

    @Test fun aSeasonSaysHowManyAreSeen() {
        val eps = SeriesFinder.detect(lost, emptyList())[0].episodes
        assertEquals("1 of 3 watched", Resume.seasonInfo(eps, mapOf(lost[0].path to "990000:1000000:5", lost[1].path to "400000:1000000:5")))
        assertEquals("3 episodes", Resume.seasonInfo(eps, emptyMap()))
        assertEquals("1 episode", Resume.seasonInfo(eps.take(1), emptyMap()))
    }
}
