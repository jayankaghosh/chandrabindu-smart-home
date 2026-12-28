package com.chandrabindu.home.data

import org.json.JSONArray
import org.json.JSONObject

/** One card: a file, a whole series (with its first episode as [entry]), one episode of it, or something [wanted] that isn't on the drive. */
data class DriveCard(val entry: DriveEntry, val series: Series? = null, val episode: Episode? = null, val wanted: Boolean = false) {
    /** What it is known by, for its focus and its rating: a path, or a series' id. */
    val id: String get() = if (series != null && episode == null) series.id else entry.path
    val title: String get() = series?.title ?: MediaTitles.titleOf(entry)
}

/** [key] is unique on the page; the cards are in order. */
data class DriveRow(val key: String, val label: String, val cards: List<DriveCard>)

/** A card in its row. As the card to focus once a player closes: the last one opened, in the row it came from. */
data class DriveAt(val row: String, val id: String, /** Its series, for a card that has moved on to another episode. */ val series: String? = null)

/** The saved places of one person on this TV: films and episodes by path, series by id. */
data class Places(val films: Map<String, String> = emptyMap(), val series: Map<String, String> = emptyMap())

/** The hub's answer to an AI search: the films (by path) and series (by folder) that fit, and the words it keeps on them. */
data class Found(val ids: Set<String>, val words: List<String>) {
    val text get() = if (ids.isEmpty()) "The AI found nothing that fits" else "Found ${ids.size}"

    companion object {
        fun parse(o: JSONObject) = Found(strings(o.optJSONArray("ids")).toSet(), strings(o.optJSONArray("words")))
    }
}

data class Wanted(val title: String, val year: Int?, val why: String)

/** From the hub: this person's likes (1) and dislikes (-1) by card id, and what they suggest. [due]: ask again and wait for new titles.
 * [rows]: the narrow groups that suit them, best first; null from an older hub. [best]: ids that go first in each row, best match first. */
data class Taste(val ratings: Map<String, Int> = emptyMap(), val suggested: List<String> = emptyList(), val wanted: List<Wanted> = emptyList(), val due: Boolean = false, val rows: List<String>? = null, val best: List<String> = emptyList()) {
    companion object {
        fun parse(o: JSONObject): Taste {
            val ratings = o.optJSONObject("ratings")
            val wanted = o.optJSONArray("wanted")
            return Taste(
                ratings?.keys()?.asSequence()?.associateWith { ratings.optInt(it) }.orEmpty(),
                strings(o.optJSONArray("suggested")),
                (0 until (wanted?.length() ?: 0)).mapNotNull { i ->
                    val w = wanted?.optJSONObject(i) ?: return@mapNotNull null
                    Wanted(str(w, "title") ?: return@mapNotNull null, nat(w, "year"), str(w, "why").orEmpty())
                },
                o.optBoolean("due"),
                o.optJSONArray("rows")?.let(::strings),
                strings(o.optJSONArray("best")),
            )
        }
    }
}

private fun str(o: JSONObject, name: String) = (o.opt(name) as? String)?.trim()?.ifEmpty { null }
private fun nat(o: JSONObject, name: String) = (o.opt(name) as? Int)?.takeIf { it >= 0 }
private fun strings(a: JSONArray?): List<String> = (0 until (a?.length() ?: 0)).mapNotNull { (a?.opt(it) as? String)?.trim()?.ifEmpty { null } }
private fun objects(o: JSONObject?, name: String): List<JSONObject> = o?.optJSONArray(name)?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()

/**
 * Theatre/Library/library.json, the one file that says what the films and series on the drive are, and what the Drive's pages
 * make of it: Home's rows, the genres and the search. Its paths start from the top of the drive (main README, "Adding
 * films and shows"). [videos] are all of them, with their details; [plain] the films. A video that is neither a listed film
 * nor an episode of [series] is in none of them. [narrow]: the narrow groups; each person sees the ones that suit them.
 */
data class DriveLibrary(val videos: List<DriveEntry>, val plain: List<DriveEntry>, val series: List<Series>, val narrow: List<String> = emptyList()) {
    /** Nothing for Home's rows. */
    val homeEmpty = plain.isEmpty() && series.isEmpty()

    fun homeRows(places: Places, taste: Taste) = withAgain(newRows(places, taste), places)

    /** Without what this person has seen: that is only in Continue watching, Watch it again and Search. */
    private fun unseen(places: Places) = copy(plain = plain.filter { seenAt(DriveCard(it), places) == 0L }, series = series.filter { seenAt(seriesCards(listOf(it)).first(), places) == 0L })

    /** The [rows] with Watch it again in the middle, the one seen last first. */
    private fun withAgain(rows: List<DriveRow>, places: Places): List<DriveRow> {
        val cards = (fileCards(plain) + seriesCards(series)).map { it to seenAt(it, places) }
            .filter { (card, at) -> at > 0 && !isContinuing(card, places) }.sortedByDescending { it.second }.map { it.first }
        if (cards.isEmpty()) return rows
        val middle = (rows.size + 1) / 2
        return rows.take(middle) + DriveRow("again", "Watch it again", cards) + rows.drop(middle)
    }

    /** All but Watch it again. */
    private fun newRows(places: Places, taste: Taste): List<DriveRow> {
        val (_, plain, series) = unseen(places)
        val byId = (fileCards(plain) + seriesCards(series)).associateBy { it.id }
        return (
            listOf(
                DriveRow("continue", "Continue watching", continueRow(places)),
                DriveRow("recent", "Recently added", recentlyAdded(plain, series, RECENT)),
                DriveRow("suggested", "You might like", taste.suggested.distinct().mapNotNull { byId[it] }),
                DriveRow("wanted", "Worth adding to the drive", taste.wanted.map(::wantedCard).distinctBy { it.id }),
                DriveRow("series", "Series", seriesCards(series)),
            ) + genreRows(plain, series, narrow, taste.rows ?: narrow, taste.best)
            ).filter { it.cards.isNotEmpty() }
    }

    /** Films and Series are laid out like Home, with all of them in one row, in order of title, before the genres. */
    fun filmRows(places: Places, taste: Taste) =
        copy(series = emptyList()).pageRows("All films", places, taste) { new -> fileCards(new.plain.sortedBy { MediaTitles.titleOf(it).lowercase() }) }

    fun seriesRows(places: Places, taste: Taste) = copy(plain = emptyList()).pageRows("All series", places, taste) { seriesCards(it.series) }

    private fun pageRows(label: String, places: Places, taste: Taste, cards: (DriveLibrary) -> List<DriveCard>): List<DriveRow> {
        val all = DriveRow("all", label, cards(unseen(places)))
        // A row that only holds all of them again is left out.
        val (genres, rest) = newRows(places, taste.copy(wanted = emptyList())).filter {
            it.key == "continue" || if (it.key == "recent") all.cards.size > 1 else it.cards.size < all.cards.size && it.key != "more"
        }.partition { it.key.startsWith("genre/") }
        return withAgain((rest + all + genres).filter { it.cards.isNotEmpty() }, places)
    }

    /** Films with a place to offer, and the episode to carry on with of each series in progress, the one watched last first. */
    private fun continueRow(places: Places): List<DriveCard> {
        val films = fileCards(plain).filter { isContinuing(it, places) }.map { it to Resume.watchedAt(places.films.getValue(it.id)) }
        val shows = SeriesProgress.inProgress(places.series, series).mapNotNull { (s, p) -> s.resume(p)?.let { (ep, _) -> DriveCard(ep.entry, s, ep) to p.at } }
        return (films + shows).sortedByDescending { it.second }.map { it.first }
    }

    private class Words(val title: List<String>, val more: List<String>, val own: List<String>)

    /** The words each film, series, episode or file is found by, split once: thousands of them are looked through at every key. */
    private val words = java.util.IdentityHashMap<Any, Words>()
    private fun wordsOf(x: Any, title: String, own: String = title, more: () -> List<String> = { emptyList() }) =
        words.getOrPut(x) { Words(split(title), more().flatMap(::split), split(own)) }

    /**
     * Films, series and episodes for what was typed so far. Every word has to start one of a card's
     * words. Titles come first, then genres, keywords, the year and what the AI search found it by; an episode counts only by its own title.
     */
    fun find(q: String): List<DriveCard> {
        val asked = split(q)
        val films = fileCards(plain)
        val shows = seriesCards(series)
        if (asked.isEmpty()) return films + shows
        fun starts(words: List<String>, w: String) = words.any { it.startsWith(w) }
        fun score(w: Words): Int {
            // Only an episode's own title differs from its whole one, and it has no `more`.
            if (!asked.all { starts(w.title, it) || starts(w.more, it) } || asked.none { starts(w.own, it) || starts(w.more, it) }) return 0
            if (!asked.all { starts(w.title, it) }) return 1
            return if (w.own.joinToString(" ").startsWith(asked.joinToString(" "))) 3 else 2
        }
        fun tags(genres: List<String>, keywords: List<String>, found: List<String>, year: Int?) = genres + keywords + found + listOfNotNull(year?.toString())
        val scored = films.map { it to score(wordsOf(it.entry, it.title) { it.entry.run { tags(genres, keywords, found, year) } }) } +
            shows.map { it to score(wordsOf(it.series!!, it.title) { it.series.run { tags(genres, keywords, found, year) } }) } +
            series.flatMap { s -> s.episodes.filter { it.title != null }.map { e -> DriveCard(e.entry, s, e) to score(wordsOf(e, "${s.title} ${e.title}", e.title!!)) } }
        return scored.filter { it.second > 0 }.sortedByDescending { it.second }.take(FOUND).map { it.first }
    }

    /** The library as the hub keeps it after an AI search, so [find] finds the same without loading it again. */
    fun with(f: Found): DriveLibrary {
        if (f.ids.isEmpty()) return this
        fun now(was: List<String>, id: String) = was.filter { it !in f.words } + if (id in f.ids) f.words else emptyList()
        return copy(plain = plain.map { it.copy(found = now(it.found, it.path)) }, series = series.map { it.copy(found = now(it.found, it.id)) })
    }

    companion object {
        const val FILE = "Theatre/Library/library.json"
        const val MAX_BYTES = 16 * 1024 * 1024
        private const val RECENT = 30
        private const val FOUND = 60

        /** What is listed but not among [videos] is left out; without a readable file, series are still found by their file names. */
        fun parse(text: String?, videos: List<DriveEntry>): DriveLibrary {
            val o = try { text?.let { JSONObject(it.removePrefix("\uFEFF")) } } catch (_: Exception) { null }
            val films = objects(o, "films").mapNotNull { f -> (str(f, "file") ?: return@mapNotNull null) to f }.toMap()
            val all = videos.map { v ->
                val f = films[v.path] ?: return@map v
                val title = str(f, "title") ?: return@map v
                v.copy(
                    title = title, year = nat(f, "year"), description = str(f, "description"), genres = strings(f.optJSONArray("genres")),
                    keywords = strings(f.optJSONArray("keywords")), found = strings(f.optJSONArray("found")), poster = str(f, "poster"), backdrop = str(f, "backdrop"),
                )
            }
            val byPath = all.associateBy { it.path }
            val listed = objects(o, "series").mapNotNull { s ->
                val folder = str(s, "folder") ?: return@mapNotNull null
                val title = str(s, "title") ?: return@mapNotNull null
                val episodes = objects(s, "seasons").flatMap { n ->
                    objects(n, "episodes").mapNotNull { e ->
                        Episode(
                            nat(n, "season") ?: return@mapNotNull null, nat(e, "episode") ?: return@mapNotNull null, str(e, "title"),
                            byPath[e.optString("file")] ?: return@mapNotNull null, str(e, "description"), nat(e, "nextAt"),
                        )
                    }
                }
                // Listed twice, a file or a folder would be two cards with one id.
                if (episodes.isEmpty()) null else Series(
                    folder, title, SeriesFinder.sorted(episodes).distinctBy { it.entry.path }, description = str(s, "description"), year = nat(s, "year"), genres = strings(s.optJSONArray("genres")),
                    keywords = strings(s.optJSONArray("keywords")), found = strings(s.optJSONArray("found")), poster = str(s, "poster"), backdrop = str(s, "backdrop"),
                )
            }.distinctBy { it.id }
            val series = SeriesFinder.detect(all, listed)
            // Without a readable library nothing says which are films, so all of them stay with the films.
            val told = o?.optJSONArray("films") != null || o?.optJSONArray("series") != null
            val plain = SeriesFinder.plain(all, series).filter { v -> !told || films[v.path]?.let { str(it, "title") } != null }
            return DriveLibrary(all, plain, series, strings(o?.optJSONArray("rows")))
        }

        fun fileCards(entries: List<DriveEntry>) = entries.map { DriveCard(it) }
        fun seriesCards(series: List<Series>) = series.map { DriveCard(it.episodes.first().entry, it) }

        /** Whether Continue watching has this film, or the series this card is of. */
        fun isContinuing(card: DriveCard, places: Places): Boolean =
            if (card.series != null) card.series.resume(SeriesProgress.parse(places.series[card.series.id])) != null
            else Resume.parse(places.films[card.entry.path])?.let { (pos, dur) -> Resume.shouldOffer(pos, dur) } == true

        /**
         * When this film, or the whole series, was last watched to the end; 0 when it wasn't. The hub keeps "seen:" places, so one being
         * watched again still counts (lib/drivePlaces.ts). A series is over after its last episode, or once each one was seen.
         */
        private fun seenAt(card: DriveCard, places: Places): Long {
            fun end(path: String) = listOf(path, "seen:$path").maxOf { k ->
                val saved = places.films[k]
                if (Resume.parse(saved)?.let { (pos, dur) -> dur > 0 && pos >= dur * 0.95 } == true) Resume.watchedAt(saved!!).coerceAtLeast(1) else 0
            }
            val series = card.series ?: return end(card.entry.path)
            val ends = series.episodes.map { end(it.entry.path) }
            if (ends.all { it > 0 }) return ends.max()
            val p = SeriesProgress.parse(places.series[series.id])
            return if (p != null && p.finished && p.path == series.episodes.last().entry.path) p.at.coerceAtLeast(1) else 0
        }

        /**
         * What to save so that this film, or the whole series this card is of, was never played: a length of 0 says so.
         * Nothing is deleted, as the other devices must hear of it. Only the changed places.
         */
        fun forget(card: DriveCard, places: Places, now: Long): Places {
            val gone = Resume.format(0, 0, now)
            val series = card.series ?: return Places(mapOf(card.entry.path to gone))
            val last = SeriesProgress.parse(places.series[series.id])?.path
            return Places(
                series.entries.filter { it.path in places.films }.associate { it.path to gone },
                last?.let { mapOf(series.id to SeriesProgress(it, 0, 0, now).format()) }.orEmpty(),
            )
        }

        /** The files alone: what the players move through. */
        fun filesOf(cards: List<DriveCard>) = cards.filter { it.series == null && !it.wanted }.map { it.entry }

        /** The card [at] in the rows, or the first card if it has gone. Null without rows. */
        fun pickIn(rows: List<DriveRow>, at: DriveAt?): Pair<DriveRow, DriveCard>? {
            val row = rows.firstOrNull { it.key == at?.row }
            val card = row?.cards?.run { firstOrNull { it.id == at?.id } ?: firstOrNull { at?.series != null && it.series?.id == at.series } }
            return if (card != null) row to card else rows.firstOrNull()?.let { it to it.cards.first() }
        }

        /** Films and series mixed, newest first, [limit] in all. A series is one card, as new as its newest episode. */
        fun recentlyAdded(films: List<DriveEntry>, series: List<Series>, limit: Int): List<DriveCard> =
            (fileCards(films) + seriesCards(series)).sortedByDescending { c -> c.series?.episodes?.maxOf { it.entry.mtime } ?: c.entry.mtime }.take(limit)

        /**
         * All the thrillers together, all the horrors together: the groups in [first] in that order, then the rest, the widest last.
         * A narrow group that isn't in [first] is left out: it doesn't suit this person.
         * In each row the ones in [best] come first, in that order.
         * Films without a genre end up in "More films".
         */
        fun genreRows(films: List<DriveEntry>, series: List<Series>, narrow: List<String> = emptyList(), first: List<String> = narrow, best: List<String> = emptyList()): List<DriveRow> {
            val rank = best.withIndex().associate { (i, id) -> id to i }
            val place = first.withIndex().associate { (i, label) -> "genre/${label.lowercase()}" to i }
            val hidden = narrow.map { "genre/${it.lowercase()}" } - place.keys
            return (fileCards(films) + seriesCards(series)).sortedBy { rank[it.id] ?: best.size }.flatMap { c -> (c.series?.genres ?: c.entry.genres).distinctBy { it.lowercase() }.map { it to c } }
                .groupBy({ it.first.lowercase() }) { it }
                .map { (key, l) -> DriveRow("genre/$key", l.last().first, l.map { it.second }) }
                .filter { it.key !in hidden }
                .sortedWith(compareBy({ place[it.key] ?: first.size }, { it.cards.size }, { it.label })) +
                listOf(DriveRow("more", "More films", fileCards(films.filter { it.genres.isEmpty() }))).filter { it.cards.isNotEmpty() }
        }

        /** The hub knows it by this name too (lib/driveTaste.ts). */
        private fun wantedCard(w: Wanted) = DriveCard(
            DriveEntry("wanted:${w.title}${w.year?.let { " ($it)" }.orEmpty()}", w.title, "", "", DriveKind.VIDEO, 0, 0, title = w.title, year = w.year, description = w.why),
            wanted = true,
        )

        private val QUOTES = Regex("['’]")
        private val BETWEEN = Regex("[\\s._,;:!?()\\[\\]{}&/\"-]+")
        private fun split(s: String) = s.lowercase().replace(QUOTES, "").split(BETWEEN).filter { it.isNotEmpty() }
    }
}

/** What a card says about itself: one line about it, a line for under the card, the description, and how far in it was left (0 to 1). */
data class CardWords(val title: String, val info: String, val under: String, val about: String?, val progress: Float?) {
    companion object {
        fun of(c: DriveCard, places: Places): CardWords {
            val (entry, series, episode, wanted) = c
            val at = Resume.parse(places.films[entry.path])?.takeIf { (pos, dur) -> !wanted && (series == null || episode != null) && Resume.shouldOffer(pos, dur) }
            val left = at?.let { (pos, dur) -> Resume.timeLeft(pos, dur) }
            val progress = at?.let { (pos, dur) -> pos.toFloat() / dur }
            fun parts(vararg p: Any?) = p.filterNotNull().filter { it != "" }.joinToString("  ·  ")
            if (series != null && episode != null) {
                val name = "${episode.code}, ${episode.label}"
                return CardWords(c.title, parts(name, left), name, episode.description ?: series.description, progress)
            }
            if (series != null) return CardWords(c.title, parts(series.year, series.info, series.genres.take(2).joinToString(", ")), series.info, series.description, null)
            val info = if (wanted) parts(entry.year, "Not on the drive yet") else parts(entry.year, entry.genres.take(2).joinToString(", "), left)
            return CardWords(c.title, info, left ?: entry.year?.toString().orEmpty(), entry.description, progress)
        }
    }
}

/** Search's on-screen keyboard. */
object DriveSearch {
    val KEYS: List<List<String>> = "abcdefghijklmnopqrstuvwxyz1234567890".map { it.toString() }.chunked(6) + listOf(listOf("Space", "Delete", "Clear"))
    private const val MOST = 40

    /** The query after one key. */
    fun typed(q: String, key: String): String = when (key) {
        "Space" -> if (q.isEmpty() || q.endsWith(' ')) q else "$q "
        "Delete" -> q.dropLast(1)
        "Clear" -> ""
        else -> (q + key).take(MOST)
    }
}
