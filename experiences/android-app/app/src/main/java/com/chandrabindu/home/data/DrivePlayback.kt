package com.chandrabindu.home.data

import java.util.Locale

/** Where a film was left, kept (see [DrivePlaces]) per hub, user and drive path as "position:duration:watchedAt" in milliseconds. */
object Resume {
    const val PREFS = "tv-films"

    /** Before places were kept per person: by path alone. */
    const val OLD_PREFS = "drive-resume"

    fun key(hubId: String?, username: String?, path: String) = SeriesProgress.key(hubId, username, path)

    /** One person's places by path. [all] is the prefs. */
    fun of(all: Map<String, *>, hubId: String?, username: String?): Map<String, String> {
        val mine = key(hubId, username, "")
        return all.mapNotNull { (k, v) -> if (k.startsWith(mine) && v is String) k.removePrefix(mine) to v else null }.toMap()
    }

    /** What to add to the prefs ([now]) from the [old] ones: they go to whoever opens the Drive first after the update. */
    fun adopted(old: Map<String, *>, now: Map<String, *>, hubId: String?, username: String?): Map<String, String> =
        old.mapNotNull { (path, v) -> (v as? String)?.let { key(hubId, username, path) to it } }.filter { it.first !in now }.toMap()

    /** Worth asking about: 30 seconds in or more, and short of the last 5 %. */
    fun shouldOffer(posMs: Long, durMs: Long) = durMs > 0 && posMs >= 30_000 && posMs < durMs * 0.95

    /** Worth keeping: a finished film stays too, so its episode shows as watched. */
    fun keeps(posMs: Long) = posMs >= 30_000

    /** What to keep. Hardly started counts as the beginning, and is kept: every other device must hear that the film was started over. */
    fun toKeep(posMs: Long, durMs: Long, at: Long = System.currentTimeMillis()) = format(if (keeps(posMs)) posMs else 0, durMs, at)

    /** Seen to the last 5 %. */
    fun watched(posMs: Long, durMs: Long) = durMs > 0 && keeps(posMs) && !shouldOffer(posMs, durMs)

    /** "3 of 25 watched", or how many there are. [saved] is the places by path. */
    fun seasonInfo(episodes: List<Episode>, saved: Map<String, String>): String {
        val seen = episodes.count { e -> parse(saved[e.entry.path])?.let { (pos, dur) -> watched(pos, dur) } == true }
        return if (seen > 0) "$seen of ${episodes.size} watched" else "${episodes.size} episode${if (episodes.size == 1) "" else "s"}"
    }

    /**
     * Whether a place is worth saving. A film that [refuses] jumps starts from the beginning however it was resumed,
     * so the place it was [resumedMs] at stays until the film passes it.
     */
    fun counts(posMs: Long, resumedMs: Long, refuses: Boolean) = !refuses || posMs >= resumedMs

    fun format(posMs: Long, durMs: Long, at: Long = System.currentTimeMillis()) = "$posMs:$durMs:$at"

    fun parse(s: String?): Pair<Long, Long>? {
        val parts = s?.split(':')?.takeIf { it.size in 2..3 } ?: return null
        val pos = parts[0].toLongOrNull() ?: return null
        val dur = parts[1].toLongOrNull() ?: return null
        return pos to dur
    }

    /** When it was last watched (0 for places saved before this was kept). */
    fun watchedAt(s: String): Long = s.split(':').getOrNull(2)?.toLongOrNull() ?: 0

    /** 41:20, or 1:02:03 past the hour. */
    fun clock(ms: Long): String {
        val t = ms.coerceAtLeast(0) / 1000
        val h = t / 3600
        val m = t % 3600 / 60
        val s = t % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
    }

    /** "28 min left", or "1 h 2 min left" from an hour up. */
    fun timeLeft(posMs: Long, durMs: Long): String {
        val m = ((durMs - posMs + 59_999) / 60_000).coerceAtLeast(1)
        return if (m < 60) "$m min left" else "${m / 60} h ${if (m % 60 > 0) "${m % 60} min " else ""}left"
    }
}

/** Left / right on the TV player: a press jumps 10 s; holding jumps 30 s every few key repeats. */
object TvSeek {
    // Remotes repeat a held key about 20 times a second; every 4th keeps a hold quick but watchable.
    const val HOLD_EVERY = 4

    fun step(repeat: Int): Long = when {
        repeat == 0 -> 10_000
        repeat % HOLD_EVERY == 0 -> 30_000
        else -> 0
    }

    /** Never before the start or past the end (when the end is known). */
    fun target(posMs: Long, durMs: Long, deltaMs: Long): Long {
        val t = (posMs + deltaMs).coerceAtLeast(0)
        return if (durMs > 0) t.coerceAtMost(durMs) else t
    }

    /**
     * True for a film with no seek index, which the player would restart from the beginning.
     * While it is still loading the player calls every film not seekable, so that says nothing yet.
     */
    fun refuses(loaded: Boolean, seekable: Boolean) = loaded && !seekable
}

/** Taps on left or right in a row, shown as one jump: "+30 s". */
data class SeekRun(val ms: Long, val at: Long) {
    val text get() = "${if (ms < 0) "−" else "+"}${kotlin.math.abs(ms) / 1000} s"

    companion object {
        private const val SAME_RUN_MS = 900

        fun after(was: SeekRun?, by: Long, now: Long) =
            SeekRun(if (was != null && (was.ms < 0) == (by < 0) && now - was.at < SAME_RUN_MS) was.ms + by else by, now)
    }
}

/** Names for the sounds or subtitles inside a film. Their own titles often say little ("DTS @ 1.5 mbps"), so only a commentary's counts. */
object TrackNames {
    /** [tracks]: each one's language code and title. */
    fun of(tracks: List<Pair<String?, String?>>): List<String> {
        val names = tracks.mapIndexed { i, (code, title) ->
            val lang = code?.takeIf { it != "und" }?.let { c -> Locale.forLanguageTag(c).getDisplayLanguage(Locale.ENGLISH).takeIf { it.isNotEmpty() && it != c } } ?: "Track ${i + 1}"
            fun says(word: String) = title?.contains(word, ignoreCase = true) == true
            when {
                says("comment") -> "$lang, commentary"
                says("sdh") -> "$lang (SDH)"
                says("forced") -> "$lang (forced)"
                else -> lang
            }
        }
        return names.mapIndexed { i, n -> names.take(i).count { it == n }.let { if (it > 0) "$n ${it + 1}" else n } }
    }
}

/** What the player does with a Back key while something over the film (its buttons, a panel) has the focus. Android 13 and newer never send it one: the back handler hears instead. */
enum class TvBack {
    LEAVE, TAKE, STEP;

    companion object {
        /** Both halves are taken then: one let through would only move the focus out of it. */
        fun key(inside: Boolean, up: Boolean, canceled: Boolean) = when {
            !inside -> LEAVE
            up && !canceled -> STEP
            else -> TAKE
        }
    }
}

object DriveNav {
    /** The next ([dir] 1) or previous (-1) image in the folder after [path], or null at either end. */
    fun neighbour(entries: List<DriveEntry>, path: String, dir: Int): DriveEntry? {
        val images = entries.filter { it.kind == DriveKind.IMAGE }
        val i = images.indexOfFirst { it.path == path }
        return if (i < 0) null else images.getOrNull(i + dir)
    }
}

/** Why a film stopped for good, from the player's error code (PlaybackException's numbers). */
enum class Trouble {
    FORMAT, HUB, OTHER;

    companion object {
        fun of(code: Int, opened: Boolean) = when {
            code == 2001 || code == 2002 -> HUB
            // Reading the file (3xxx) or decoding it (4xxx). Once it has played, the format is fine.
            code in 3_000..4_999 && !opened -> FORMAT
            else -> OTHER
        }

        /** A decoder that gives up mid film works again once restarted, unless it was restarted a few times [lately] already. */
        fun mends(code: Int, opened: Boolean, lately: Int) = opened && code in 4_000..4_999 && lately < 3
    }
}
