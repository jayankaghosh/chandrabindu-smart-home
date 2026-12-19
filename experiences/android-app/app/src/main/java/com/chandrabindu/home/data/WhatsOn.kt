package com.chandrabindu.home.data

/** The "What's on" sheet behind the home "N on" chip: exactly what makes up the count. */
object WhatsOn {
    /** [actionable] is false for a password-locked room (or a panel that can't take a command now). */
    data class Row(val ref: ControlRef, val actionable: Boolean)
    data class Group(val room: Room, val rows: List<Row>)

    fun on(s: HomeState): List<Group> = s.rooms.mapNotNull { room ->
        val rows = room.devices.filter { !it.bluetooth }.flatMap { d ->
            d.functions.filter { !it.superProtected && Controls.countsAsOn(it, s.value(d.id, it.code)) }
                .map { ControlRef(room, d, it) }
        }.map { Row(it, s.block(it) == Block.NONE) }
        if (rows.isEmpty()) null else Group(room, rows)
    }

    fun actionable(groups: List<Group>): List<ControlRef> = groups.flatMap { g -> g.rows.filter { it.actionable }.map { it.ref } }

    /** What the tile and Goodnight send to switch a control off. */
    fun offValue(fn: DeviceFunction): JsonValue = if (fn.type == "Boolean") JsonValue.Bool(false) else JsonValue.Str("0")
}

/** The "Offline" sheet behind the home "N offline" chip: each offline panel once, in its first room. */
object OfflineList {
    data class Group(val room: Room, val devices: List<UiDevice>)

    fun of(s: HomeState): List<Group> {
        val seen = mutableSetOf<String>()
        return s.rooms.mapNotNull { room ->
            val devices = room.devices.filter { it.id in s.offline && seen.add(it.id) }
            if (devices.isEmpty()) null else Group(room, devices)
        }
    }

    fun controls(d: UiDevice) = d.functions.filter(Controls::isListed).joinToString(" · ") { it.name }
}
