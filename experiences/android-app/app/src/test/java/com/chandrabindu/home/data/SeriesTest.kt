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

    private fun byPath(l: List<DriveEntry>) = l.associateBy { it.path }

    @Test fun readsSeriesJsonWithRelativePathsSortedAndMissingFilesSkipped() {
        val json = """
            {"title": "Lost", "seasons": [
              {"season": 2, "episodes": [{"episode": 1, "file": "Season 2/Lost.S02E01.mkv"}]},
              {"season": 1, "episodes": [
                {"episode": 2, "file": "Season 1/Lost.S01E02.mkv"},
                {"episode": 1, "file": "./Season 1/Lost.S01E01.mkv", "title": "Pilot, Part 1"},
                {"episode": 3, "file": "Season 1/gone.mkv"},
                {"episode": 4, "file": "../Other/Lost.S01E01.mkv"},
                {"episode": 5, "file": "/joy/Shows/Lost/Season 1/Lost.S01E01.mkv"}
              ]}
            ]}
        """.trimIndent()
        val s = SeriesFinder.parse(json, "joy/Shows/Lost/series.json", byPath(lost))!!
        assertEquals("Lost", s.title)
        assertEquals("joy/Shows/Lost", s.folder)
        assertEquals(listOf(1 to 1, 1 to 2, 2 to 1), s.episodes.map { it.season to it.number })
        assertEquals("Pilot, Part 1", s.episodes[0].label)
        assertEquals("Episode 2", s.episodes[1].label)
        assertEquals(listOf(1, 2), s.seasons)
        assertEquals(2, s.season(1).size)
    }

    @Test fun seriesTitleDefaultsToTheFolderName() {
        val json = """{"seasons":[{"season":1,"episodes":[{"episode":1,"file":"Season 1/Lost.S01E01.mkv"}]}]}"""
        assertEquals("Lost", SeriesFinder.parse(json, "joy/Shows/Lost/series.json", byPath(lost))!!.title)
    }

    @Test fun brokenOrEmptySeriesJsonIsIgnored() {
        val videos = byPath(lost)
        assertNull(SeriesFinder.parse(null, "joy/Shows/Lost/series.json", videos))
        assertNull(SeriesFinder.parse("{not json", "joy/Shows/Lost/series.json", videos))
        assertNull(SeriesFinder.parse("""{"seasons": "nope"}""", "joy/Shows/Lost/series.json", videos))
        assertNull(SeriesFinder.parse("""{"seasons":[{"season":1,"episodes":[{"episode":1,"file":"none.mkv"}]}]}""", "joy/Shows/Lost/series.json", videos))
        assertTrue(SeriesFinder.isSeriesFile("Series.JSON"))
        assertFalse(SeriesFinder.isSeriesFile("my-series.json"))
    }

    @Test fun findsSeasonAndEpisodeInFileNames() {
        assertEquals(1 to 2, SeriesFinder.episodeOf("Lost.S01E02.720p.mkv"))
        assertEquals(1 to 2, SeriesFinder.episodeOf("lost s1e2.mp4"))
        assertEquals(1 to 2, SeriesFinder.episodeOf("Lost 1x02 Pilot.mkv"))
        assertEquals(10 to 113, SeriesFinder.episodeOf("Show_S10E113.mkv"))
        assertNull(SeriesFinder.episodeOf("1920x1080 clip.mp4"))
        assertNull(SeriesFinder.episodeOf("The Movie (2019).mkv"))
        assertNull(SeriesFinder.episodeOf("Bless1e2.mkv"))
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

    @Test fun seriesJsonWinsAndEpisodesLeaveThePlainRows() {
        val extra = v("joy/Shows/Lost/Season 3/Lost.S03E01.mkv") // not listed in series.json
        val films = listOf(v("joy/Films/Film.2001.mkv"))
        val json = SeriesFinder.parse(
            """{"title":"LOST","seasons":[{"season":1,"episodes":[{"episode":1,"file":"Season 1/Lost.S01E01.mkv"},{"episode":2,"file":"Season 1/Lost.S01E02.mkv"}]}]}""",
            "joy/Shows/Lost/series.json", byPath(lost),
        )!!
        val all = SeriesFinder.detect(lost + extra + films, listOf(json))
        assertEquals(listOf("LOST"), all.map { it.title })
        assertEquals(
            listOf("joy/Shows/Lost/Season 2/Lost.S02E01.mkv", "joy/Shows/Lost/Season 3/Lost.S03E01.mkv", "joy/Films/Film.2001.mkv"),
            SeriesFinder.plain(lost + extra + films, all).map { it.path },
        )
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
        val s = Series("f", "Lost", listOf(ep(0)))
        assertEquals("Resume Special 3, 1:00", s.playLabel(SeriesProgress(lost[0].path, 60_000, 600_000, 0)))
    }

    @Test fun specialsComeAfterTheNumberedSeasons() {
        val l = listOf("joy/Lost/Specials/Lost.S00E01.mkv", "joy/Lost/Season 1/Lost.S01E01.mkv", "joy/Lost/Season 1/Lost.S01E02.mkv").map { v(it) }
        val s = SeriesFinder.detect(l, emptyList())[0]
        assertEquals(listOf(1, 0), s.seasons)
        assertEquals(1 to 1, s.episodes.first().let { it.season to it.number })
    }

    @Test fun nullTitlesAndAByteOrderMarkAreHandled() {
        val json = "\uFEFF" + """{"title": null, "seasons":[{"season":1,"episodes":[{"episode":1,"file":"Season 1/Lost.S01E01.mkv","title":null}]}]}"""
        val s = SeriesFinder.parse(json, "joy/Shows/Lost/series.json", byPath(lost))!!
        assertEquals("Lost", s.title)
        assertEquals("Episode 1", s.episodes[0].label)
    }

    @Test fun playLabelSaysPlayWhenThePlaceIsTheStart() {
        val s = SeriesFinder.detect(lost, emptyList())[0]
        val ep2 = s.episodes[1].entry.path
        assertEquals("Play", s.playLabel(null))
        assertEquals("Resume S1 E2, 12:31", s.playLabel(SeriesProgress(ep2, 751_000, 2_400_000, 5)))
        assertEquals("Play S2 E1", s.playLabel(SeriesProgress(ep2, 2_400_000, 2_400_000, 5)))
    }

    @Test fun inProgressSeriesAreListedMostRecentFirst() {
        val lostS = SeriesFinder.detect(lost, emptyList())[0]
        val other = SeriesFinder.detect(listOf(v("joy/Show.S01E01.mkv"), v("joy/Show.S01E02.mkv")), emptyList())[0]
        val done = SeriesFinder.detect(listOf(v("joy/Done/Season 1/D.S01E01.mkv"), v("joy/Done/Season 1/D.S01E02.mkv")), emptyList())[0]
        val saved = mapOf(
            SeriesProgress.key("h", "joy", lostS.id) to SeriesProgress(lostS.episodes[0].entry.path, 10, 100, 1).format(),
            SeriesProgress.key("h", "joy", other.id) to SeriesProgress(other.episodes[0].entry.path, 100, 100, 2).format(),
            SeriesProgress.key("h", "joy", done.id) to SeriesProgress(done.episodes[1].entry.path, 100, 100, 3).format(),
            SeriesProgress.key("h", "ann", lostS.id) to SeriesProgress(lostS.episodes[1].entry.path, 10, 100, 9).format(),
        )
        val list = SeriesProgress.inProgress(saved, "h", "joy", listOf(lostS, other, done))
        assertEquals(listOf(other.id, lostS.id), list.map { it.first.id })
        assertEquals(10L, list[1].second.pos)
    }

    @Test fun readsDescriptionsOfTheSeriesAndItsEpisodes() {
        val json = """{"title": "Lost", "description": " On an island. ", "seasons": [{"season": 1, "episodes": [
            {"episode": 1, "file": "Season 1/Lost.S01E01.mkv", "description": "They crash."},
            {"episode": 2, "file": "Season 1/Lost.S01E02.mkv", "description": null}]}]}"""
        val s = SeriesFinder.parse(json, "joy/Shows/Lost/series.json", byPath(lost))!!
        assertEquals("On an island.", s.description)
        assertEquals(listOf("They crash.", null), s.episodes.map { it.description })
    }

    @Test fun filmJsonDescribesFilmsByTheirFileOnlyInsideItsFolder() {
        val json = """{"films": [{"file": "A.mkv", "description": "A film."}, {"file": "x/B.mkv", "description": "Another."},
            {"file": "../C.mkv", "description": "Out"}, {"file": "/D.mkv", "description": "Out"}, {"file": "E.mkv"}, null]}"""
        assertEquals(mapOf("Movies/A.mkv" to "A film.", "Movies/x/B.mkv" to "Another."), SeriesFinder.films(json, "Movies/film.json"))
        assertEquals("A film.", SeriesFinder.films(json, "film.json")["A.mkv"])
        for (bad in listOf(null, "{", "null", """{"films":3}""")) assertTrue(SeriesFinder.films(bad, "film.json").isEmpty())
        assertTrue(SeriesFinder.isInfoFile("Film.json") && SeriesFinder.isInfoFile("series.json"))
        assertFalse(SeriesFinder.isInfoFile("my-film.json"))
    }
}
