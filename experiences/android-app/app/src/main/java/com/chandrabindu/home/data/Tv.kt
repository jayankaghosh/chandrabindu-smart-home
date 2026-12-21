package com.chandrabindu.home.data

import android.app.UiModeManager
import android.content.Context
import android.content.res.Configuration
import org.json.JSONObject
import kotlin.math.roundToLong

/** Fire TV and Android TV get the 10-foot layout; everything else is a phone. */
object Tv {
    fun decide(uiModeTelevision: Boolean, leanback: Boolean, fireTv: Boolean) = uiModeTelevision || leanback || fireTv

    @Volatile private var cached: Boolean? = null

    fun isTv(context: Context): Boolean = cached ?: run {
        val ui = context.getSystemService(UiModeManager::class.java)?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        val pm = context.packageManager
        // Debug builds only: `adb shell settings put global chandrabindu_tv 1` tries the TV layout on a phone emulator.
        val forced = com.chandrabindu.home.BuildConfig.DEBUG &&
            android.provider.Settings.Global.getInt(context.contentResolver, "chandrabindu_tv", 0) == 1
        decide(ui || forced, pm.hasSystemFeature("android.software.leanback"), pm.hasSystemFeature("amazon.hardware.fire_tv"))
            .also { cached = it }
    }
}

object TvKeys {
    enum class Act { NONE, CLICK, MENU }

    /** The remote's Select: a tap clicks, holding it (key repeats) opens the menu once and the release then does nothing. */
    class Select {
        private var held = false
        private var menuShown = false

        fun down(repeat: Int): Act {
            if (repeat == 0) {
                held = true
                menuShown = false
                return Act.NONE
            }
            if (held && !menuShown) {
                menuShown = true
                return Act.MENU
            }
            return Act.NONE
        }

        fun up(): Act {
            val click = held && !menuShown
            held = false
            return if (click) Act.CLICK else Act.NONE
        }
    }

    fun columns(widthDp: Float, tileDp: Float, gapDp: Float) = ((widthDp + gapDp) / (tileDp + gapDp)).toInt().coerceAtLeast(1)
}

/** Left / right on a focused fan or dimmer tile. Null at either end, so the key moves focus instead. */
object TvStep {
    fun next(fn: DeviceFunction, current: JsonValue?, dir: Int): JsonValue? = when (fn.type) {
        "Enum" -> {
            val i = fn.range.indexOf(current?.string ?: "").coerceAtLeast(0)
            fn.range.getOrNull(i + dir)?.let { JsonValue.Str(it) }
        }
        "Integer" -> {
            val low = fn.min ?: 0.0
            val high = maxOf(fn.max ?: 100.0, low + 1)
            val grid = (fn.step ?: 1.0).coerceAtLeast(1.0)
            val step = maxOf(grid, ((high - low) / 10 / grid).roundToLong() * grid)
            val now = (current?.number ?: low).coerceIn(low, high)
            val raw = (now + dir * step).coerceIn(low, high)
            val snapped = if (raw == low || raw == high) raw else low + ((raw - low) / grid).roundToLong() * grid
            if (snapped == now) null else JsonValue.Num(snapped)
        }
        else -> null
    }
}

/**
 * Sign-in with a pairing code minted on a signed-in phone or the web (POST /api/pairing/code),
 * exchanged at POST /api/pairing/token for an ordinary session.
 */
object Pairing {
    const val LENGTH = 6

    fun clean(input: String) = input.filter(Char::isDigit).take(LENGTH)
    fun ready(code: String) = code.length == LENGTH && code.all(Char::isDigit)
    fun body(code: String): JSONObject = JSONObject().put("code", code).put("client", "android-tv")

    fun error(status: Int, message: String?): String = when (status) {
        401 -> "That code didn't work. Codes last 5 minutes and work once; make a new one."
        403, 503 -> "This hub doesn't take pairing codes from a TV yet. Sign in with your password instead."
        else -> message?.takeIf { it.isNotBlank() } ?: "Something went wrong."
    }
}

/**
 * The TV opens on a choice of two sides, Home Control and Drive, and Back from either side's top
 * level returns to that choice (Back there leaves the app).
 */
object TvSides {
    enum class Side { HOME, DRIVE }

    /** Drive can be picked only once the hub says it's set up; [enabled] is null while that's being asked. */
    fun driveNote(enabled: Boolean?): String = when (enabled) {
        null -> "Checking the drive"
        false -> "The drive isn't set up on this hub"
        true -> "Films, music, photos and documents"
    }

    enum class HomeBack { TO_RAIL, TO_HOME_VIEW, TO_LAUNCHER }

    /** Home Control: the content goes to the rail, the rail to Home, Home to the launcher. */
    fun homeBack(railFocused: Boolean, atHome: Boolean) = when {
        !railFocused -> HomeBack.TO_RAIL
        !atHome -> HomeBack.TO_HOME_VIEW
        else -> HomeBack.TO_LAUNCHER
    }

    enum class DriveBack { CLOSE_SEARCH, CLEAR_QUERY, TO_TOP, TO_LAUNCHER }

    /** Drive: close the search, then clear its results, then go up to the top bar, then to the launcher. */
    fun driveBack(searching: Boolean, hasQuery: Boolean, topFocused: Boolean) = when {
        searching -> DriveBack.CLOSE_SEARCH
        hasQuery -> DriveBack.CLEAR_QUERY
        !topFocused -> DriveBack.TO_TOP
        else -> DriveBack.TO_LAUNCHER
    }
}
