package com.chandrabindu.home.data

import android.content.Context

/** What the TV player's Lights panel offers. Port of the Vega app's lights.ts. */
object TvLights {
    /** This TV's [room] (null until one is picked) and its controls, then the person's favourites from the other rooms. */
    data class Offer(val room: Room?, val here: List<ControlRef>, val favourites: List<ControlRef>)

    /** Rooms worth picking for this TV. */
    fun rooms(s: HomeState) = s.rooms.filter { it.devices.isNotEmpty() && !it.isBlocked }

    fun of(s: HomeState, roomId: String?): Offer {
        val room = rooms(s).firstOrNull { it.id == roomId }
        // Never over a film: anything protected, the main power switch, button locks, Bluetooth and locked rooms. A plug is its switch alone.
        val all = s.allControls.filter { !it.fn.protected && !it.fn.superProtected && !it.room.isBlocked && (!it.device.plug || it.fn == Power.switchFn(it.device)) }
        return Offer(
            room,
            all.filter { it.room.id == room?.id },
            s.favourites.mapNotNull { f -> all.firstOrNull { it.device.id == f.deviceId && it.fn.code == f.code && it.room.id != room?.id } },
        )
    }
}

/** Which room this TV stands in, for its player's Lights. Kept on this TV only, per hub. */
object TvRoomPref {
    private fun prefs(c: Context) = c.getSharedPreferences("ui", Context.MODE_PRIVATE)
    fun get(c: Context, hubId: String?): String? = prefs(c).getString("tv-room:${hubId.orEmpty()}", null)
    fun set(c: Context, hubId: String?, roomId: String) = prefs(c).edit().putString("tv-room:${hubId.orEmpty()}", roomId).apply()
}
