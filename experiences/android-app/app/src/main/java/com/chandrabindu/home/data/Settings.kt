package com.chandrabindu.home.data

import org.json.JSONObject
import java.util.Base64
import kotlin.math.ceil

data class HubUser(val username: String, val role: String, val twoFactor: Boolean) {
    val isAdmin: Boolean get() = role == "admin"
}

/** Pure rules behind the Settings panels (components/Settings.tsx and its children). */
object SettingsLogic {
    /** The onboarding owner's reserved username. */
    const val SUPER_ADMIN = "admin"

    /** Role change, authenticator reset and delete: never on your own row or the super admin. */
    fun canManage(username: String, me: String) =
        !username.equals(me, ignoreCase = true) && !username.equals(SUPER_ADMIN, ignoreCase = true)

    /** GET /api/users: the users and who is asking. */
    fun users(o: JSONObject): Pair<List<HubUser>, String?> {
        val a = o.optJSONArray("users")
        val users = (0 until (a?.length() ?: 0)).mapNotNull { i ->
            val u = a!!.optJSONObject(i) ?: return@mapNotNull null
            val name = u.optString("username").ifEmpty { return@mapNotNull null }
            HubUser(name, if (u.optString("role") == "admin") "admin" else "user", u.optBoolean("twoFactor", false))
        }
        return users to o.optString("me").ifEmpty { null }
    }

    /** /api/rooms says who we are now; a changed role replaces the stored one (no sign-out). */
    fun liveRole(session: StoredSession?, rooms: JSONObject): StoredSession? {
        val me = rooms.optJSONObject("me") ?: return null
        session ?: return null
        val role = me.optString("role").ifEmpty { return null }
        if (!me.optString("username").equals(session.username, ignoreCase = true) || role == session.role) return null
        return session.copy(role = role)
    }

    /** PUT /api/location body: both blank clears; null when the numbers aren't a valid place. */
    fun locationBody(lat: String, lng: String): JSONObject? {
        val la = lat.trim()
        val ln = lng.trim()
        if (la.isEmpty() && ln.isEmpty()) return JSONObject().put("clear", true)
        val a = la.toDoubleOrNull() ?: return null
        val b = ln.toDoubleOrNull() ?: return null
        if (a !in -90.0..90.0 || b !in -180.0..180.0) return null
        return JSONObject().put("lat", a).put("lng", b)
    }

    /** GoodnightSettings.tsx: rooms with devices, in the saved order, new ones at the end. */
    fun goodnightRows(rooms: List<Room>, order: List<String>): List<Room> {
        val pos = order.withIndex().reversed().associate { it.value to it.index }
        return rooms.withIndex().filter { it.value.devices.isNotEmpty() }
            .sortedBy { pos[it.value.id] ?: (1_000_000 + it.index) }
            .map { it.value }
    }

    /** The "Current:" line of SuperProtectedSettings.tsx; [options] maps "deviceId::code" to a label. */
    fun lifelineLabel(status: JSONObject, options: Map<String, String>): String {
        val v = status.optJSONObject("value")
        if (!status.optBoolean("configured") || v == null) return "Not set yet"
        if (v.optBoolean("none")) return "Main switch is not a smart switch"
        return options["${v.optString("deviceId")}::${v.optString("code")}"] ?: "A switch that is no longer in the catalog"
    }

    /** Whole seconds left on a pairing code (DevicePairing.tsx countdown); [expiresAt] is epoch ms. */
    fun remaining(expiresAt: Double, nowMs: Long): Int = maxOf(0, ceil((expiresAt - nowMs) / 1000).toInt())

    fun mmss(seconds: Int) = "${seconds / 60}:" + "%02d".format(seconds % 60)

    /** "ABCDEFGH" -> "ABCD EFGH", for typing a key in by hand. */
    fun chunked(s: String, size: Int = 4) = s.chunked(size).joinToString(" ")

    /** The bytes of a base64 data URL (the authenticator setup QR). */
    fun dataUrlBytes(url: String): ByteArray? {
        if (!url.startsWith("data:")) return null
        val i = url.indexOf(";base64,").takeIf { it >= 0 } ?: return null
        return runCatching { Base64.getDecoder().decode(url.substring(i + 8)) }.getOrNull()
    }
}

/** A QR code as dark runs: each run is (x, y, length) in modules; [size] includes the margin. */
class Qr(val size: Int, val runs: List<IntArray>)

/** Reads the SVG the hub's qrcode package writes (one stroke path of "M x y h n m dx 0 h n" runs). */
object QrSvg {
    fun parse(svg: String): Qr? {
        val size = Regex("""viewBox="0 0 (\d+) \d+"""").find(svg)?.groupValues?.get(1)?.toIntOrNull() ?: return null
        val d = Regex("""<path[^>]*stroke="[^"]*"[^>]*\sd="([^"]*)"""").find(svg)?.groupValues?.get(1) ?: return null
        val runs = mutableListOf<IntArray>()
        var x = 0.0
        var y = 0.0
        for (m in Regex("""([MmHh])(-?[\d.]+)(?:\s(-?[\d.]+))?""").findAll(d)) {
            val a = m.groupValues[2].toDouble()
            when (m.groupValues[1]) {
                "M" -> { x = a; y = m.groupValues[3].toDoubleOrNull() ?: y }
                "m" -> { x += a; y += m.groupValues[3].toDoubleOrNull() ?: 0.0 }
                "h" -> { runs += intArrayOf(x.toInt(), y.toInt(), a.toInt()); x += a }
                "H" -> { runs += intArrayOf(x.toInt(), y.toInt(), (a - x).toInt()); x = a }
            }
        }
        return if (runs.isEmpty()) null else Qr(size, runs)
    }
}
