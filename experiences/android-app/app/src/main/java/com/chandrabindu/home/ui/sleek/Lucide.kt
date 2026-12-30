package com.chandrabindu.home.ui.sleek

import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

// Generated from lucide-react 0.408 (ISC licence), the icon set the web app uses,
// so the Android screens draw the same glyphs. Stroke width 2, round caps/joins.
object Lucide {
    private fun icon(name: String, vararg paths: String): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        for (d in paths) {
            b.addPath(
                pathData = addPathNodes(d),
                fill = null,
                stroke = SolidColor(androidx.compose.ui.graphics.Color.Black),
                strokeLineWidth = 2f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
        }
        return b.build()
    }

    val Star: ImageVector by lazy {
        icon(
            "star",
            "M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z",
        )
    }

    val LayoutGrid: ImageVector by lazy {
        icon(
            "layout-grid",
            "M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z",
            "M15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z",
            "M15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z",
            "M4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z",
        )
    }

    val Play: ImageVector by lazy {
        icon(
            "play",
            "M6 3L20 12L6 21L6 3Z",
        )
    }

    val Zap: ImageVector by lazy {
        icon(
            "zap",
            "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z",
        )
    }

    val Command: ImageVector by lazy {
        icon(
            "command",
            "M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3",
        )
    }

    val Link2: ImageVector by lazy {
        icon(
            "link-2",
            "M9 17H7A5 5 0 0 1 7 7h2",
            "M15 7h2a5 5 0 1 1 0 10h-2",
            "M8 12L16 12",
        )
    }

    val BarChart3: ImageVector by lazy {
        icon(
            "bar-chart-3",
            "M3 3v18h18",
            "M18 17V9",
            "M13 17V5",
            "M8 17v-3",
        )
    }

    val Sparkles: ImageVector by lazy {
        icon(
            "sparkles",
            "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z",
            "M20 3v4",
            "M22 5h-4",
            "M4 17v2",
            "M5 18H3",
        )
    }

    val Lightbulb: ImageVector by lazy {
        icon(
            "lightbulb",
            "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5",
            "M9 18h6",
            "M10 22h4",
        )
    }

    val Fan: ImageVector by lazy {
        icon(
            "fan",
            "M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z",
            "M12 12v.01",
        )
    }

    val Plug: ImageVector by lazy {
        icon(
            "plug",
            "M12 22v-5",
            "M9 8V2",
            "M15 8V2",
            "M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z",
        )
    }

    val Lock: ImageVector by lazy {
        icon(
            "lock",
            "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2Z",
            "M7 11V7a5 5 0 0 1 10 0v4",
        )
    }

    val Power: ImageVector by lazy {
        icon(
            "power",
            "M12 2v10",
            "M18.4 6.6a9 9 0 1 1-12.77.04",
        )
    }

    val ChevronLeft: ImageVector by lazy {
        icon(
            "chevron-left",
            "m15 18-6-6 6-6",
        )
    }

    val ChevronRight: ImageVector by lazy {
        icon(
            "chevron-right",
            "m9 18 6-6-6-6",
        )
    }

    val House: ImageVector by lazy {
        icon(
            "house",
            "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8",
            "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
        )
    }

    val Moon: ImageVector by lazy {
        icon(
            "moon",
            "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z",
        )
    }

    val Sun: ImageVector by lazy {
        icon(
            "sun",
            "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
            "M12 2v2",
            "M12 20v2",
            "m4.93 4.93 1.41 1.41",
            "m17.66 17.66 1.41 1.41",
            "M2 12h2",
            "M20 12h2",
            "m6.34 17.66-1.41 1.41",
            "m19.07 4.93-1.41 1.41",
        )
    }

    val Settings: ImageVector by lazy {
        icon(
            "settings",
            "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
            "M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
        )
    }

    val LogOut: ImageVector by lazy {
        icon(
            "log-out",
            "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",
            "M16 17L21 12L16 7",
            "M21 12L9 12",
        )
    }

    val BedDouble: ImageVector by lazy {
        icon(
            "bed-double",
            "M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8",
            "M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4",
            "M12 4v6",
            "M2 18h20",
        )
    }

    val Sofa: ImageVector by lazy {
        icon(
            "sofa",
            "M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3",
            "M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z",
            "M4 18v2",
            "M20 18v2",
            "M12 4v9",
        )
    }

    val CookingPot: ImageVector by lazy {
        icon(
            "cooking-pot",
            "M2 12h20",
            "M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8",
            "m4 8 16-4",
            "m8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8",
        )
    }

    val Bath: ImageVector by lazy {
        icon(
            "bath",
            "M9 6 6.5 3.5a1.5 1.5 0 0 0-1-.5C4.683 3 4 3.683 4 4.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
            "M10 5L8 7",
            "M2 12L22 12",
            "M7 19L7 21",
            "M17 19L17 21",
        )
    }

    val Utensils: ImageVector by lazy {
        icon(
            "utensils",
            "M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2",
            "M7 2v20",
            "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7",
        )
    }

    val Laptop: ImageVector by lazy {
        icon(
            "laptop",
            "M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16",
        )
    }

    val Car: ImageVector by lazy {
        icon(
            "car",
            "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2",
            "M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
            "M9 17h6",
            "M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
        )
    }

    val Trees: ImageVector by lazy {
        icon(
            "trees",
            "M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z",
            "M7 16v6",
            "M13 19v3",
            "M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5",
        )
    }

    val DoorOpen: ImageVector by lazy {
        icon(
            "door-open",
            "M13 4h3a2 2 0 0 1 2 2v14",
            "M2 20h3",
            "M13 20h9",
            "M10 12v.01",
            "M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z",
        )
    }

    val ShieldCheck: ImageVector by lazy {
        icon(
            "shield-check",
            "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
            "m9 12 2 2 4-4",
        )
    }

    val ShieldAlert: ImageVector by lazy {
        icon(
            "shield-alert",
            "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
            "M12 8v4",
            "M12 16h.01",
        )
    }

    val Bluetooth: ImageVector by lazy {
        icon(
            "bluetooth",
            "m7 7 10 10-5 5V2l5 5L7 17",
        )
    }

    val LockOpen: ImageVector by lazy {
        icon(
            "lock-open",
            "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2Z",
            "M7 11V7a5 5 0 0 1 9.9-1",
        )
    }

    val X: ImageVector by lazy {
        icon(
            "x",
            "M18 6 6 18",
            "m6 6 12 12",
        )
    }

    val Check: ImageVector by lazy {
        icon(
            "check",
            "M20 6 9 17l-5-5",
        )
    }

    val PowerOff: ImageVector by lazy {
        icon(
            "power-off",
            "M18.36 6.64A9 9 0 0 1 20.77 15",
            "M6.16 6.16a9 9 0 1 0 12.68 12.68",
            "M12 2v4",
            "m2 2 20 20",
        )
    }

    val Bot: ImageVector by lazy {
        icon(
            "bot",
            "M12 8V4H8",
            "M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2Z",
            "M2 14h2",
            "M20 14h2",
            "M15 13v2",
            "M9 13v2",
        )
    }

    val Send: ImageVector by lazy {
        icon(
            "send",
            "m22 2-7 20-4-9-9-4Z",
            "M22 2 11 13",
        )
    }

    val User: ImageVector by lazy {
        icon(
            "user",
            "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",
            "M8 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
        )
    }

    val Globe: ImageVector by lazy {
        icon(
            "globe",
            "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
            "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20",
            "M2 12h20",
        )
    }

    val PlugZap: ImageVector by lazy {
        icon(
            "plug-zap",
            "M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z",
            "m2 22 3-3",
            "M7.5 13.5 10 11",
            "M10.5 16.5 13 14",
            "m18 3-4 4h6l-4 4",
        )
    }

    val Ban: ImageVector by lazy {
        icon(
            "ban",
            "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
            "m4.9 4.9 14.2 14.2",
        )
    }

    val WandSparkles: ImageVector by lazy {
        icon(
            "wand-sparkles",
            "m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72",
            "m14 7 3 3",
            "M5 6v4",
            "M19 14v4",
            "M10 2v2",
            "M7 8H3",
            "M21 16h-4",
            "M11 3H9",
        )
    }

    val LoaderCircle: ImageVector by lazy {
        icon(
            "loader-circle",
            "M21 12a9 9 0 1 1-6.219-8.56",
        )
    }

    val ArrowRight: ImageVector by lazy {
        icon(
            "arrow-right",
            "M5 12h14",
            "m12 5 7 7-7 7",
        )
    }

    val WifiOff: ImageVector by lazy {
        icon(
            "wifi-off",
            "M12 20h.01",
            "M8.5 16.429a5 5 0 0 1 7 0",
            "M5 12.859a10 10 0 0 1 5.17-2.69",
            "M19 12.859a10 10 0 0 0-2.007-1.523",
            "M2 8.82a15 15 0 0 1 4.177-2.643",
            "M22 8.82a15 15 0 0 0-11.288-3.764",
            "m2 2 20 20",
        )
    }

    val KeyRound: ImageVector by lazy {
        icon(
            "key-round",
            "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z",
            "M16 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0",
        )
    }

    val RefreshCw: ImageVector by lazy {
        icon(
            "refresh-cw",
            "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
            "M21 3v5h-5",
            "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
            "M8 16H3v5",
        )
    }

    val Plus: ImageVector by lazy {
        icon(
            "plus",
            "M5 12h14",
            "M12 5v14",
        )
    }

    val Activity: ImageVector by lazy {
        icon(
            "activity",
            "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2",
        )
    }

    val ToggleRight: ImageVector by lazy {
        icon(
            "toggle-right",
            "M8 6h8a6 6 0 0 1 6 6v0a6 6 0 0 1 -6 6h-8a6 6 0 0 1 -6 -6v0a6 6 0 0 1 6 -6Z",
            "M14 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
        )
    }

    val Clock: ImageVector by lazy {
        icon(
            "clock",
            "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
            "M12 6L12 12L16 14",
        )
    }

    val AlarmClock: ImageVector by lazy {
        icon(
            "alarm-clock",
            "M4 13a8 8 0 1 0 16 0a8 8 0 1 0 -16 0",
            "M12 9v4l2 2",
            "M5 3 2 6",
            "m22 6-3-3",
            "M6.38 18.7 4 21",
            "M17.64 18.67 20 21",
        )
    }

    val TriangleAlert: ImageVector by lazy {
        icon(
            "triangle-alert",
            "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
            "M12 9v4",
            "M12 17h.01",
        )
    }

    val Leaf: ImageVector by lazy {
        icon(
            "leaf",
            "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z",
            "M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12",
        )
    }

    val Info: ImageVector by lazy {
        icon(
            "info",
            "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
            "M12 16v-4",
            "M12 8h.01",
        )
    }

    val TrendingUp: ImageVector by lazy {
        icon(
            "trending-up",
            "M22 7L13.5 15.5L8.5 10.5L2 17",
            "M16 7L22 7L22 13",
        )
    }

    val Telescope: ImageVector by lazy {
        icon(
            "telescope",
            "m10.065 12.493-6.18 1.318a.934.934 0 0 1-1.108-.702l-.537-2.15a1.07 1.07 0 0 1 .691-1.265l13.504-4.44",
            "m13.56 11.747 4.332-.924",
            "m16 21-3.105-6.21",
            "M16.485 5.94a2 2 0 0 1 1.455-2.425l1.09-.272a1 1 0 0 1 1.212.727l1.515 6.06a1 1 0 0 1-.727 1.213l-1.09.272a2 2 0 0 1-2.425-1.455z",
            "m6.158 8.633 1.114 4.456",
            "m8 21 3.105-6.21",
            "M10 13a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
        )
    }

    val ArrowLeft: ImageVector by lazy {
        icon(
            "arrow-left",
            "m12 19-7-7 7-7",
            "M19 12H5",
        )
    }

    val Undo2: ImageVector by lazy {
        icon(
            "undo-2",
            "M9 14 4 9l5-5",
            "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11",
        )
    }

    val ChevronUp: ImageVector by lazy {
        icon(
            "chevron-up",
            "m18 15-6-6-6 6",
        )
    }

    val Tv: ImageVector by lazy {
        icon(
            "tv",
            "M17 2l-5 5l-5 -5",
            "M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2z",
        )
    }

    val ScanLine: ImageVector by lazy {
        icon(
            "scan-line",
            "M3 7V5a2 2 0 0 1 2-2h2",
            "M17 3h2a2 2 0 0 1 2 2v2",
            "M21 17v2a2 2 0 0 1-2 2h-2",
            "M7 21H5a2 2 0 0 1-2-2v-2",
            "M7 12h10",
        )
    }

    val ThumbsUp: ImageVector by lazy {
        icon(
            "thumbs-up",
            "M7 10v12",
            "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
        )
    }

    val ThumbsDown: ImageVector by lazy {
        icon(
            "thumbs-down",
            "M17 14V2",
            "M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z",
        )
    }

    val Pencil: ImageVector by lazy {
        icon(
            "pencil",
            "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
            "m15 5 4 4",
        )
    }

    val Server: ImageVector by lazy {
        icon(
            "server",
            "M4 2h16a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2Z",
            "M4 14h16a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2Z",
            "M6 6L6.01 6",
            "M6 18L6.01 18",
        )
    }

    val Maximize2: ImageVector by lazy {
        icon(
            "maximize-2",
            "M15 3L21 3L21 9",
            "M9 21L3 21L3 15",
            "M21 3L14 10",
            "M3 21L10 14",
        )
    }

    val Minimize2: ImageVector by lazy {
        icon(
            "minimize-2",
            "M4 14L10 14L10 20",
            "M20 10L14 10L14 4",
            "M14 10L21 3",
            "M3 21L10 14",
        )
    }

    val Copy: ImageVector by lazy {
        icon(
            "copy",
            "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2Z",
            "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
        )
    }

    val Trash2: ImageVector by lazy {
        icon(
            "trash-2",
            "M3 6h18",
            "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6",
            "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2",
            "M10 11L10 17",
            "M14 11L14 17",
        )
    }

    val Download: ImageVector by lazy {
        icon(
            "download",
            "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
            "M7 10 L12 15 L17 10",
            "M12 15L12 3",
        )
    }

    val Upload: ImageVector by lazy {
        icon(
            "upload",
            "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
            "M17 8 L12 3 L7 8",
            "M12 3L12 15",
        )
    }

    val Monitor: ImageVector by lazy {
        icon(
            "monitor",
            "M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2Z",
            "M8 21L16 21",
            "M12 17L12 21",
        )
    }

    val Mic: ImageVector by lazy {
        icon(
            "mic",
            "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z",
            "M19 10v2a7 7 0 0 1-14 0v-2",
            "M12 19L12 22",
        )
    }

    val MicOff: ImageVector by lazy {
        icon(
            "mic-off",
            "M2 2L22 22",
            "M18.89 13.23A7.12 7.12 0 0 0 19 12v-2",
            "M5 10v2a7 7 0 0 0 12 5",
            "M15 9.34V5a3 3 0 0 0-5.68-1.33",
            "M9 9v3a3 3 0 0 0 5.12 2.12",
            "M12 19L12 22",
        )
    }

    val Image: ImageVector by lazy {
        icon(
            "image",
            "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2Z",
            "M7 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
            "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21",
        )
    }

    val UserPlus: ImageVector by lazy {
        icon(
            "user-plus",
            "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
            "M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
            "M19 8L19 14",
            "M22 11L16 11",
        )
    }

    val Users: ImageVector by lazy {
        icon(
            "users",
            "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
            "M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
            "M22 21v-2a4 4 0 0 0-3-3.87",
            "M16 3.13a4 4 0 0 1 0 7.75",
        )
    }

    val Shield: ImageVector by lazy {
        icon(
            "shield",
        )
    }

    val ChevronDown: ImageVector by lazy {
        icon(
            "chevron-down",
            "m6 9 6 6 6-6",
        )
    }

    val Volume2: ImageVector by lazy {
        icon(
            "volume-2",
            "M11 5 L6 9 L2 9 L2 15 L6 15 L11 19 L11 5Z",
            "M15.54 8.46a5 5 0 0 1 0 7.07",
            "M19.07 4.93a10 10 0 0 1 0 14.14",
        )
    }

    val VolumeX: ImageVector by lazy {
        icon(
            "volume-x",
            "M11 5 L6 9 L2 9 L2 15 L6 15 L11 19 L11 5Z",
            "M22 9L16 15",
            "M16 9L22 15",
        )
    }

    val Link: ImageVector by lazy {
        icon(
            "link",
            "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
            "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
        )
    }

    val Phone: ImageVector by lazy {
        icon(
            "phone",
        )
    }

    val PhoneOff: ImageVector by lazy {
        icon(
            "phone-off",
            "M22 2L2 22",
        )
    }

    val HousePlug: ImageVector by lazy {
        icon(
            "house-plug",
            "M10 12V8.964",
            "M14 12V8.964",
            "M15 12a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-2a1 1 0 0 1 1-1z",
            "M8.5 21H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v-2",
        )
    }

    val ImagePlus: ImageVector by lazy {
        icon(
            "image-plus",
            "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7",
            "M16 5L22 5",
            "M19 2L19 8",
            "M7 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
            "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21",
        )
    }

    val Minus: ImageVector by lazy {
        icon(
            "minus",
            "M5 12h14",
        )
    }

    val BatteryCharging: ImageVector by lazy {
        icon(
            "battery-charging",
            "M15 7h1a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2",
            "M6 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h1",
            "m11 7-3 5h4l-3 5",
            "M22 11L22 13",
        )
    }

    val Coins: ImageVector by lazy {
        icon(
            "coins",
            "M2 8a6 6 0 1 0 12 0a6 6 0 1 0 -12 0",
            "M18.09 10.37A6 6 0 1 1 10.34 18",
            "M7 6h1v4",
            "m16.71 13.88.7.71-2.82 2.82",
        )
    }

    val Square: ImageVector by lazy {
        icon("square", "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2Z")
    }

    val Folder: ImageVector by lazy {
        icon(
            "folder",
            "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
        )
    }

    val File: ImageVector by lazy {
        icon(
            "file",
            "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",
            "M14 2v4a2 2 0 0 0 2 2h4",
        )
    }

    val FileText: ImageVector by lazy {
        icon(
            "file-text",
            "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",
            "M14 2v4a2 2 0 0 0 2 2h4",
            "M10 9H8",
            "M16 13H8",
            "M16 17H8",
        )
    }

    val Video: ImageVector by lazy {
        icon(
            "video",
            "m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5",
            "M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z",
        )
    }

    val Film: ImageVector by lazy {
        icon(
            "film",
            "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2Z",
            "M7 3v18",
            "M3 7.5h4",
            "M3 12h18",
            "M3 16.5h4",
            "M17 3v18",
            "M17 7.5h4",
            "M17 16.5h4",
        )
    }

    val Music: ImageVector by lazy {
        icon(
            "music",
            "M9 18V5l12-2v13",
            "M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
            "M15 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
        )
    }

    val Dices: ImageVector by lazy {
        icon(
            "dices",
            "M4 10h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z",
            "m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6",
            "M6 18h.01",
            "M10 14h.01",
            "M15 6h.01",
            "M18 9h.01",
        )
    }

    val HardDrive: ImageVector by lazy {
        icon(
            "hard-drive",
            "M22 12L2 12",
            "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
            "M6 16L6.01 16",
            "M10 16L10.01 16",
        )
    }

    val FolderPlus: ImageVector by lazy {
        icon(
            "folder-plus",
            "M12 10v6",
            "M9 13h6",
            "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
        )
    }

    val List: ImageVector by lazy {
        icon(
            "list",
            "M8 6L21 6",
            "M8 12L21 12",
            "M8 18L21 18",
            "M3 6L3.01 6",
            "M3 12L3.01 12",
            "M3 18L3.01 18",
        )
    }

    val Search: ImageVector by lazy {
        icon(
            "search",
            "M3 11a8 8 0 1 0 16 0a8 8 0 1 0 -16 0",
            "m21 21-4.3-4.3",
        )
    }

    val EllipsisVertical: ImageVector by lazy {
        icon(
            "ellipsis-vertical",
            "M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
            "M11 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
            "M11 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
        )
    }

    val FolderInput: ImageVector by lazy {
        icon(
            "folder-input",
            "M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1",
            "M2 13h10",
            "m9 16 3-3-3-3",
        )
    }

    val ArrowDownAZ: ImageVector by lazy {
        icon(
            "arrow-down-a-z",
            "m3 16 4 4 4-4",
            "M7 20V4",
            "M20 8h-5",
            "M15 10V6.5a2.5 2.5 0 0 1 5 0V10",
            "M15 14h5l-5 6h5",
        )
    }

    val ArrowUpAZ: ImageVector by lazy {
        icon(
            "arrow-up-a-z",
            "m3 8 4-4 4 4",
            "M7 4v16",
            "M20 8h-5",
            "M15 10V6.5a2.5 2.5 0 0 1 5 0V10",
            "M15 14h5l-5 6h5",
        )
    }

    val CircleAlert: ImageVector by lazy {
        icon(
            "circle-alert",
            "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0",
            "M12 8L12 12",
            "M12 16L12.01 16",
        )
    }

    val Share2: ImageVector by lazy {
        icon(
            "share-2",
            "M15 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
            "M3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
            "M15 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
            "M8.59 13.51L15.42 17.49",
            "M15.41 6.51L8.59 10.49",
        )
    }

    val Smartphone: ImageVector by lazy {
        icon(
            "smartphone",
            "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2Z",
            "M12 18h.01",
        )
    }

    val Tablet: ImageVector by lazy {
        icon(
            "tablet",
            "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2Z",
            "M12 18L12.01 18",
        )
    }

    val SkipForward: ImageVector by lazy {
        icon(
            "skip-forward",
            "M5 4L15 12L5 20L5 4Z",
            "M19 5L19 19",
        )
    }

    val Captions: ImageVector by lazy {
        icon(
            "captions",
            "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2Z",
            "M7 15h4M15 15h2M7 11h2M13 11h4",
        )
    }

    val Gauge: ImageVector by lazy {
        icon(
            "gauge",
            "m12 14 4-4",
            "M3.34 19a10 10 0 1 1 17.32 0",
        )
    }

    val RotateCcw: ImageVector by lazy {
        icon(
            "rotate-ccw",
            "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
            "M3 3v5h5",
        )
    }

    val Rewind: ImageVector by lazy {
        icon(
            "rewind",
            "M11 19L2 12L11 5L11 19Z",
            "M22 19L13 12L22 5L22 19Z",
        )
    }

    val FastForward: ImageVector by lazy {
        icon(
            "fast-forward",
            "M13 19L22 12L13 5L13 19Z",
            "M2 19L11 12L2 5L2 19Z",
        )
    }

    val Pause: ImageVector by lazy {
        icon(
            "pause",
            "M15 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-14a1 1 0 0 1 1 -1Z",
            "M7 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-14a1 1 0 0 1 1 -1Z",
        )
    }
}
