package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class DriveLibraryTest {
    private fun e(path: String, kind: DriveKind = DriveKind.VIDEO, mtime: Long = 0) =
        DriveEntry(path, path.substringAfterLast('/'), path.substringBeforeLast('/', ""), "", kind, 1, mtime)

    private val files = listOf("Swan (2010)/s.mp4", "Menu/m.mkv", "Loose.2001.mkv", "Lost/S1/1.mkv", "Lost/S1/2.mkv", "Lost/S0/1.mkv", "Home/VID_1.mp4").map { e(it) }
    private val json = """{
        "films": [
          {"file": "Swan (2010)/s.mp4", "title": "Black Swan", "year": 2010, "description": " A dancer. ", "genres": ["Thriller", "Horror"], "keywords": ["ballet"], "poster": "Library/pictures/swan.jpg", "backdrop": "Library/pictures/swan-wide.jpg"},
          {"file": "Menu/m.mkv", "title": "The Menu", "year": 2022, "genres": ["Thriller"], "keywords": ["chef", "island"]},
          {"file": "gone.mkv", "title": "Gone", "genres": ["Drama"]},
          {"file": "Loose.2001.mkv", "title": "Loose"},
          {"file": "Home/VID_1.mp4"},
          null],
        "series": [
          {"folder": "Lost", "title": "Lost", "year": 2004, "description": "On an island.", "genres": ["Mystery", "Thriller"], "keywords": ["plane crash"], "poster": "Library/pictures/lost.jpg", "seasons": [
            {"season": 0, "episodes": [{"episode": 1, "file": "Lost/S0/1.mkv", "title": "Recap"}]},
            {"season": 1, "episodes": [{"episode": 2, "file": "Lost/S1/2.mkv", "title": "Walkabout", "description": "Locke hunts."}, {"episode": 1, "file": "Lost/S1/1.mkv", "title": "Pilot"}, {"episode": 3, "file": "Lost/S1/3.mkv"}]}]},
          {"folder": "Empty", "title": "Empty", "seasons": []}]}"""
    private val lib = DriveLibrary.parse(json, files)

    private fun ids(cards: List<DriveCard>) = cards.map { it.id }

    @Test fun filmsGetTheirDetailsByPathAndOthersKeepTheirCleanedName() {
        val swan = lib.videos[0]
        assertEquals(listOf("Black Swan", 2010, "A dancer.", listOf("Thriller", "Horror"), "Library/pictures/swan.jpg"), listOf(swan.title, swan.year, swan.description, swan.genres, swan.poster))
        assertEquals(listOf("Black Swan", "The Menu", "Loose"), lib.plain.map(MediaTitles::titleOf))
        assertEquals("Loose (2001)", MediaTitles.titleOf(e("Loose.2001.mkv")))
    }

    @Test fun aVideoThatIsNoListedFilmOrEpisodeIsNowhere() {
        val rows = lib.homeRows(Places(mapOf("Home/VID_1.mp4" to "60000:100000:5"), emptyMap()), Taste(suggested = listOf("Home/VID_1.mp4")))
        assertFalse("Home/VID_1.mp4" in rows.flatMap { ids(it.cards) })
        assertEquals(emptyList<String>(), ids(lib.find("vid")))
    }

    @Test fun aSeriesListsTheEpisodesThatExistInOrderSpecialsLast() {
        val lost = lib.series.single()
        assertEquals(listOf("Lost", "Lost", 2004, "On an island.", "Library/pictures/lost.jpg"), listOf(lost.id, lost.title, lost.year, lost.description, lost.poster))
        assertEquals(
            listOf(listOf(1, 1, "Pilot", null), listOf(1, 2, "Walkabout", "Locke hunts."), listOf(0, 1, "Recap", null)),
            lost.episodes.map { listOf(it.season, it.number, it.title, it.description) },
        )
    }

    @Test fun withoutAReadableLibraryEverythingIsStillThere() {
        val some = listOf("A.mkv", "Show/Show.S01E01.mkv", "Show/Show.S01E02.mkv").map { e(it) }
        for (bad in listOf(null, "", "{oops", "null", "[]", """{"films":3,"series":{}}""")) {
            val r = DriveLibrary.parse(bad, some)
            assertEquals(listOf("A.mkv"), r.plain.map { it.path })
            assertEquals(listOf("Show"), r.series.map { it.title })
        }
        assertEquals(1, DriveLibrary.parse("\uFEFF" + json, files).series.size)
    }

    @Test fun aThingListedTwiceIsOneCard() {
        val ep = """{"episode": 1, "file": "Lost/S1/1.mkv"}"""
        val show = """{"folder": "Lost", "title": "Lost", "seasons": [{"season": 1, "episodes": [$ep, $ep]}]}"""
        val r = DriveLibrary.parse("""{"films": [{"file": "Menu/m.mkv", "title": "M", "genres": ["Drama", "drama"]}], "series": [$show, $show]}""", files)
        assertEquals(1, r.series.single().episodes.size)
        assertEquals(1, DriveLibrary.genreRows(r.plain, r.series).first().cards.size)
    }

    @Test fun oneRowPerGenreTheWidestLastAndFilmsWithoutOneAtTheEnd() {
        assertEquals(
            listOf(
                "Horror" to listOf("Swan (2010)/s.mp4"), "Mystery" to listOf("Lost"),
                "Thriller" to listOf("Swan (2010)/s.mp4", "Menu/m.mkv", "Lost"), "More films" to listOf("Loose.2001.mkv"),
            ),
            DriveLibrary.genreRows(lib.plain, lib.series).map { it.label to ids(it.cards) },
        )
        // The narrow groups come first, in the library's order; a name nothing has is no row.
        val first = lib.copy(narrow = listOf("mystery", "Eerie", "Thriller"))
        assertEquals(listOf("Mystery", "Thriller", "Horror", "More films"), first.homeRows(Places(), Taste()).map { it.label }.takeLast(4))
        assertEquals(listOf("Thriller", "Horror"), first.filmRows(Places(), Taste()).map { it.label }.takeLast(2))
        assertEquals(listOf("Eerie"), DriveLibrary.parse("""{"films": [], "rows": ["Eerie", 3, " "]}""", emptyList()).narrow)
        // This person's own choice and order of them; the ones that don't suit them are gone, the rest stay.
        fun own(vararg rows: String) = first.homeRows(Places(), Taste(rows = rows.toList())).map { it.label }.drop(2)
        assertEquals(listOf("Thriller", "Mystery", "Horror", "More films"), own("Thriller", "Mystery"))
        assertEquals(listOf("Thriller", "Horror", "More films"), own("thriller"))
        assertEquals(listOf("Horror", "More films"), own())
        // The best matches start each row; the others keep the library's order.
        val thrillers = lib.homeRows(Places(), Taste(best = listOf("Lost", "gone.mkv", "Menu/m.mkv"))).single { it.label == "Thriller" }
        assertEquals(listOf("Lost", "Menu/m.mkv", "Swan (2010)/s.mp4"), ids(thrillers.cards))
    }

    @Test fun homeIsContinueWatchingRecentlyAddedSuggestionsSeriesThenGenres() {
        val places = Places(mapOf("Menu/m.mkv" to "60000:100000:5", "Lost/S1/1.mkv" to "400:1000:9"), mapOf("Lost" to "400:1000:9:Lost/S1/1.mkv"))
        val rows = lib.homeRows(places, Taste(suggested = listOf("Lost", "gone.mkv", "Lost"), wanted = listOf(Wanted("Heat", 1995, "Tense."))))
        assertEquals(
            listOf("Continue watching", "Recently added", "You might like", "Worth adding to the drive", "Series", "Horror", "Mystery", "Thriller", "More films"),
            rows.map { it.label },
        )
        // Carries on with the episode itself.
        assertEquals(listOf("Lost/S1/1.mkv", "Menu/m.mkv"), ids(rows[0].cards))
        assertEquals(1, rows[0].cards[0].episode?.number)
        assertEquals(listOf("Lost"), ids(rows[2].cards))
        val heat = rows[3].cards.single()
        assertEquals(listOf(true, "wanted:Heat (1995)", "Heat", "Tense."), listOf(heat.wanted, heat.id, heat.title, heat.entry.description))
        assertEquals(rows.size, rows.map { it.key }.toSet().size)
    }

    @Test fun filmsAndSeriesHaveRowsLikeHomeOfTheirOwnKindAlone() {
        val places = Places(mapOf("Menu/m.mkv" to "60000:100000:5"), mapOf("Lost" to "400:1000:9:Lost/S1/1.mkv"))
        val taste = Taste(suggested = listOf("Lost", "Menu/m.mkv"))
        val (swan, menu, loose) = listOf("Swan (2010)/s.mp4", "Menu/m.mkv", "Loose.2001.mkv")
        assertEquals(
            listOf(
                "Continue watching" to listOf(menu), "Recently added" to listOf(swan, menu, loose), "You might like" to listOf(menu),
                "All films" to listOf(swan, loose, menu), "Horror" to listOf(swan), "Thriller" to listOf(swan, menu),
            ),
            lib.filmRows(places, taste).map { it.label to ids(it.cards) },
        )
        // One series is not listed again under each of its genres.
        assertEquals(listOf("Continue watching" to listOf("Lost/S1/1.mkv"), "All series" to listOf("Lost")), lib.seriesRows(places, taste).map { it.label to ids(it.cards) })
    }

    @Test fun whatWasSeenIsOnlyInWatchItAgainInTheMiddle() {
        val taste = Taste(suggested = listOf("Swan (2010)/s.mp4", "Lost"))
        val (swan, menu, loose) = listOf("Swan (2010)/s.mp4", "Menu/m.mkv", "Loose.2001.mkv")
        // Swan was seen, Loose was seen and barely started again, and The Menu is being watched a second time.
        val places = Places(mapOf(swan to "99000:100000:5", loose to "0:100000:8", "seen:$loose" to "99000:100000:7", menu to "60000:100000:9", "seen:$menu" to "99000:100000:3"))
        val lost = listOf("Lost")
        assertEquals(
            listOf(
                "Continue watching" to listOf(menu), "Recently added" to lost, "You might like" to lost,
                "Watch it again" to listOf(loose, swan), "Series" to lost, "Mystery" to lost, "Thriller" to lost,
            ),
            lib.homeRows(places, taste).map { it.label to ids(it.cards) },
        )
        assertEquals(listOf("Continue watching" to listOf(menu), "Watch it again" to listOf(loose, swan)), lib.filmRows(places, taste).map { it.label to ids(it.cards) })
        assertEquals(listOf(swan), ids(lib.find("swan")))
    }

    @Test fun aSeriesIsSeenAfterItsLastEpisodeOrOnceEveryEpisodeWas() {
        fun shown(films: Map<String, String>, series: Map<String, String> = emptyMap()) = lib.seriesRows(Places(films, series), Taste()).map { it.label to ids(it.cards) }
        val again = listOf("Watch it again" to listOf("Lost"))
        assertEquals(again, shown(emptyMap(), mapOf("Lost" to "990:1000:5:Lost/S0/1.mkv")))
        assertEquals(listOf("Continue watching" to listOf("Lost/S0/1.mkv"), "All series" to listOf("Lost")), shown(emptyMap(), mapOf("Lost" to "990:1000:5:Lost/S1/2.mkv")))
        val every = mapOf("Lost/S1/1.mkv" to "400:1000:9", "seen:Lost/S1/1.mkv" to "990:1000:1", "seen:Lost/S1/2.mkv" to "990:1000:2", "Lost/S0/1.mkv" to "990:1000:3")
        assertEquals(listOf("Continue watching" to listOf("Lost/S1/1.mkv")), shown(every, mapOf("Lost" to "400:1000:9:Lost/S1/1.mkv")))
        assertEquals(again, shown(every))
    }

    @Test fun continueWatchingDropsWhatIsBarelyStartedAndPutsOldPlacesLast() {
        val places = Places(mapOf("Menu/m.mkv" to "60000:600000", "Loose.2001.mkv" to "60000:600000:5", "Swan (2010)/s.mp4" to "1000:600000:9", "gone.mkv" to "60000:600000:9"))
        assertEquals(listOf("Loose.2001.mkv", "Menu/m.mkv"), ids(lib.homeRows(places, Taste())[0].cards))
    }

    @Test fun forgettingAFilmTakesItOutOfContinueWatching() {
        val places = Places(mapOf("Menu/m.mkv" to "60000:600000:5", "Loose.2001.mkv" to "60000:600000:5"))
        val menu = DriveCard(lib.plain[1])
        assertEquals(listOf(true, false), listOf(menu, DriveCard(lib.plain[0])).map { DriveLibrary.isContinuing(it, places) })
        val gone = DriveLibrary.forget(menu, places, 9)
        assertEquals(Places(mapOf("Menu/m.mkv" to "0:0:9")), gone)
        val after = Places(places.films + gone.films, places.series + gone.series)
        assertFalse(DriveLibrary.isContinuing(menu, after))
        assertEquals(listOf("Loose.2001.mkv"), ids(lib.homeRows(after, Taste())[0].cards))
    }

    @Test fun forgettingASeriesForgetsEveryEpisodeWithAPlace() {
        val lost = lib.series.single()
        val places = Places(mapOf("Menu/m.mkv" to "60000:600000:5", "Lost/S1/1.mkv" to "990000:1000000:6", "Lost/S1/2.mkv" to "400000:1000000:7"), mapOf("Lost" to "400000:1000000:7:Lost/S1/2.mkv"))
        // The whole series, or the episode that stands for it in the row.
        for (card in listOf(DriveCard(lost.entries[0], lost), DriveCard(lost.entries[1], lost, lost.episodes[1]))) {
            assertEquals(true, DriveLibrary.isContinuing(card, places))
            val gone = DriveLibrary.forget(card, places, 9)
            assertEquals(Places(mapOf("Lost/S1/1.mkv" to "0:0:9", "Lost/S1/2.mkv" to "0:0:9"), mapOf("Lost" to "0:0:9:Lost/S1/2.mkv")), gone)
            val after = Places(places.films + gone.films, places.series + gone.series)
            assertFalse(DriveLibrary.isContinuing(card, after))
            assertEquals(listOf("Menu/m.mkv"), ids(lib.homeRows(after, Taste())[0].cards))
            assertEquals("2 episodes", Resume.seasonInfo(lost.season(1), after.films))
        }
    }

    @Test fun onlyWhatTheRowWouldShowIsBeingContinued() {
        val lost = lib.series.single()
        val card = DriveCard(lost.entries[0], lost)
        assertFalse(DriveLibrary.isContinuing(card, Places()))
        // An episode's own place says nothing about the series, and after the last one there is nothing to go on with.
        assertFalse(DriveLibrary.isContinuing(card, Places(mapOf("Lost/S1/1.mkv" to "60000:600000:5"))))
        assertFalse(DriveLibrary.isContinuing(card, Places(series = mapOf("Lost" to "990:1000:5:Lost/S0/1.mkv"))))
        assertFalse(DriveLibrary.isContinuing(DriveCard(lib.plain[1]), Places(mapOf("Menu/m.mkv" to "590000:600000:5"))))
    }

    @Test fun search() {
        val (swan, menu, lost) = listOf("Swan (2010)/s.mp4", "Menu/m.mkv", "Lost")
        for ((q, found) in listOf(
            "sw" to listOf(swan), "menu" to listOf(menu), "the m" to listOf(menu),
            "thriller" to listOf(swan, menu, lost), "ballet" to listOf(swan), "island" to listOf(menu), "2022" to listOf(menu), "horror 2010" to listOf(swan),
            "lost" to listOf(lost), "walk" to listOf("Lost/S1/2.mkv"), "lost pilot" to listOf("Lost/S1/1.mkv"),
            "zzz" to emptyList(), " " to listOf(swan, menu, "Loose.2001.mkv", lost),
        )) assertEquals(q, found, ids(lib.find(q)))
    }

    @Test fun whatTheAiSearchFoundIsFoundByItselfAfterwards() {
        val (swan, lost) = listOf("Swan (2010)/s.mp4", "Lost")
        fun DriveLibrary.of(q: String) = ids(find(q))
        assertEquals(emptyList<String>(), lib.of("aronofsky"))
        val words = listOf("aronofski", "darren aronofsky")
        val once = lib.with(Found.parse(org.json.JSONObject("{\"ids\":[\"$swan\",\"$lost\"],\"words\":[\"aronofski\",\"darren aronofsky\"]}")))
        for (q in words) assertEquals(listOf(swan, lost), once.of(q))
        val again = once.with(Found(setOf(swan), words))
        assertEquals(listOf(swan), again.of("aronofski"))
        assertEquals(listOf(swan), again.with(Found(emptySet(), words)).of("aronofski"))
        val read = DriveLibrary.parse("{\"films\":[{\"file\":\"$swan\",\"title\":\"Black Swan\",\"found\":[\"aronofski\"]}]}", listOf(e(swan)))
        assertEquals(listOf(swan), read.of("aronofski"))
    }

    @Test fun whatACardSays() {
        val lost = lib.series.single()
        val places = Places(mapOf("Menu/m.mkv" to "1200000:7800000:5", "Lost/S1/2.mkv" to "600000:2280000:9"))
        assertEquals(CardWords("Black Swan", "2010  ·  Thriller, Horror", "2010", "A dancer.", null), CardWords.of(DriveCard(lib.plain[0]), places))
        val menu = CardWords.of(DriveCard(lib.plain[1]), places)
        assertEquals("2022  ·  Thriller  ·  1 h 50 min left" to "1 h 50 min left", menu.info to menu.under)
        assertEquals(1_200_000f / 7_800_000, menu.progress!!, 0.0001f)
        val ep = lost.episodes[1]
        val show = CardWords.of(DriveCard(ep.entry, lost), places)
        assertEquals("2004  ·  2 seasons, 3 episodes  ·  Mystery, Thriller" to "On an island.", show.info to show.about)
        assertNull(show.progress)
        val one = CardWords.of(DriveCard(ep.entry, lost, ep), places)
        assertEquals(listOf("Lost", "S1 E2, Walkabout  ·  28 min left", "S1 E2, Walkabout", "Locke hunts."), listOf(one.title, one.info, one.under, one.about))
    }

    @Test fun aPickFollowsTheCardInItsOwnRowElseTheFirstCard() {
        val (a, b) = listOf(e("a.mkv", mtime = 50), e("b.mkv", mtime = 20))
        val lost = Series("tv/Lost", "Lost", listOf(Episode(1, 1, null, e("tv/Lost/1.mkv", mtime = 30)), Episode(1, 2, null, e("tv/Lost/2.mkv", mtime = 30))))
        val recent = DriveRow("recent", "Recently added", DriveLibrary.recentlyAdded(listOf(a, b), listOf(lost), 30))
        val shows = DriveRow("series", "Series", DriveLibrary.seriesCards(listOf(lost)))
        val watching = DriveRow("continue", "Continue watching", listOf(DriveCard(a), DriveCard(lost.entries[1], lost, lost.episodes[1])))
        assertEquals(listOf(a, b), DriveLibrary.filesOf(recent.cards))
        val both = listOf(recent, shows)
        assertEquals(recent to recent.cards[1], DriveLibrary.pickIn(both, DriveAt("recent", "tv/Lost")))
        assertEquals(shows to shows.cards[0], DriveLibrary.pickIn(both, DriveAt("series", "tv/Lost")))
        assertEquals(recent to recent.cards[2], DriveLibrary.pickIn(both, DriveAt("recent", "b.mkv")))
        assertEquals(recent to recent.cards[0], DriveLibrary.pickIn(both, null))
        assertEquals(recent to recent.cards[0], DriveLibrary.pickIn(both, DriveAt("continue", "a.mkv")))
        // The series has moved on to its next episode.
        assertEquals(watching to watching.cards[1], DriveLibrary.pickIn(listOf(watching), DriveAt("continue", "tv/Lost/1.mkv", "tv/Lost")))
        assertNull(DriveLibrary.pickIn(emptyList(), null))
    }

    @Test fun tasteFromTheHub() {
        val t = Taste.parse(JSONObject("""{"ratings": {"a.mkv": 1, "Lost": -1}, "suggested": ["b.mkv", 3], "wanted": [{"title": "Heat", "year": 1995, "kind": "film", "why": "Tense."}, {"year": 1}, null], "due": true, "rows": ["Eerie"], "best": ["c.mkv"]}"""))
        assertEquals(Taste(mapOf("a.mkv" to 1, "Lost" to -1), listOf("b.mkv"), listOf(Wanted("Heat", 1995, "Tense.")), true, listOf("Eerie"), listOf("c.mkv")), t)
        assertEquals(Taste(), Taste.parse(JSONObject("{}")))
    }

    @Test fun typingInSearch() {
        fun type(vararg keys: String) = keys.fold("", DriveSearch::typed)
        assertEquals("a b", type("Space", "a", "Space", "Space", "b"))
        assertEquals("a", type("a", "b", "Delete"))
        assertEquals("", type("Delete", "a", "Clear"))
        assertEquals(40, DriveSearch.typed("x".repeat(40), "y").length)
        assertEquals(36, DriveSearch.KEYS.dropLast(1).flatten().toSet().size)
    }
}
