package com.chandrabindu.home.ui.tv.games

import kotlin.math.abs

/** Where the remote is on the page, by the rules of components/games/useRemote.ts, so that it answers before the hub does. */
class Remote(private val scroller: (Int) -> Scroller?) {
    /** The button in focus, or [NONE]. */
    var on = NONE
        private set
    private var page: String? = null
    private var spots = emptyList<Spot>()
    /** The button the focus was last put on from here, not by an arrow. */
    private var put = NONE
    private var moved = false

    val spot get() = spots.firstOrNull { it.id == on }

    fun take(m: FocusNews, now: Long) {
        val fresh = m.page != page
        page = m.page
        spots = m.spots
        if (fresh) moved = false
        val start = spots.firstOrNull { it.first }
        if (fresh || spot == null) first() else if (!moved && on == put && start != null && start.id != put) first()
        if (spots.any { it.id == m.to }) on = m.to
        show(now)
    }

    private fun first() {
        put = (spots.firstOrNull { it.first } ?: spots.firstOrNull { !it.last })?.id ?: NONE
        on = put
    }

    /** An arrow: [dx], [dy] is -1, 0 or 1. True when the focus went somewhere. */
    fun arrow(dx: Int, dy: Int, now: Long): Boolean {
        moved = true
        val was = on
        val a = spot
        if (a == null) {
            first()
            if (on == NONE) on = spots.firstOrNull()?.id ?: NONE
        } else {
            var least = Float.MAX_VALUE
            for (b in spots) {
                if (b === a) continue
                val x = b.x + b.w / 2 - a.x - a.w / 2
                val y = b.y - scrolled(b) + b.h / 2 - a.y + scrolled(a) - a.h / 2
                val ahead = x * dx + y * dy
                val aside = abs(x * dy) + abs(y * dx)
                if (ahead < 4 || (dx != 0 && aside > a.h + b.h)) continue
                val far = ahead + aside * 2
                if (far < least) {
                    least = far
                    on = b.id
                }
            }
        }
        show(now)
        return on != was
    }

    private fun scrolled(s: Spot) = if (s.scroll == NONE) 0f else scroller(s.scroll)?.to ?: 0f

    /** Scrolls so that the button in focus can be seen, with a little of what is round it. */
    private fun show(now: Long) {
        val s = spot ?: return
        val box = scroller(s.scroll) ?: return
        val top = s.y - box.top
        when {
            top - ABOVE < box.to -> box.go(top - ABOVE, now)
            top + s.h + BELOW > box.to + box.h -> box.go(top + s.h + BELOW - box.h, now)
        }
    }

    // As scroll-margin of .gn-box in games.css.
    private companion object { const val ABOVE = 14f; const val BELOW = 28f }
}
