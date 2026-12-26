package com.chandrabindu.home.data

/** The phone opens on the same two sides as the TV ([TvSides]). */
object PhoneSides {
    /**
     * The side to show after [action] (null: opened from the launcher), when [now] is showing. A shortcut's work is done
     * by Home Control; anything else that opens the app only skips the start screen.
     */
    fun after(now: TvSides.Side?, action: LaunchAction?): TvSides.Side? = when (action) {
        null -> now
        LaunchAction.Open -> now ?: TvSides.Side.HOME
        else -> TvSides.Side.HOME
    }
}

/** The film player's touches. */
object FilmTouch {
    /** Which way a double tap at [x] skips: -1 on the left, 1 on the right, 0 in the middle. */
    fun side(x: Float, width: Float) = when {
        x < width * 0.4f -> -1
        x > width * 0.6f -> 1
        else -> 0
    }

    /** Where a film held on the left is by now: back at 2x from [fromMs], to the start at most. */
    fun rewindTo(fromMs: Long, heldMs: Long): Long = (fromMs - 2 * heldMs).coerceAtLeast(0)

    /** The place in the film under a finger at [x] on a line [width] long. */
    fun placeAt(x: Float, width: Float, durMs: Long): Long = if (width <= 0f) 0 else ((x / width).coerceIn(0f, 1f).toDouble() * durMs).toLong()
}
