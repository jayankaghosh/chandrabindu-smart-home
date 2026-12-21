package com.chandrabindu.home.data

/** Where a film was left, kept per drive path as "position:duration:watchedAt" in milliseconds. */
object Resume {
    const val PREFS = "drive-resume"

    /** Worth asking about: 30 seconds in or more, and short of the last 5 %. */
    fun shouldOffer(posMs: Long, durMs: Long) = durMs > 0 && posMs >= 30_000 && posMs < durMs * 0.95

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
}

object DriveNav {
    /** The next ([dir] 1) or previous (-1) image in the folder after [path], or null at either end. */
    fun neighbour(entries: List<DriveEntry>, path: String, dir: Int): DriveEntry? {
        val images = entries.filter { it.kind == DriveKind.IMAGE }
        val i = images.indexOfFirst { it.path == path }
        return if (i < 0) null else images.getOrNull(i + dir)
    }
}
