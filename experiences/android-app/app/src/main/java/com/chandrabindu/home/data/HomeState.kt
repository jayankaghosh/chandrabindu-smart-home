package com.chandrabindu.home.data

/**
 * CHECKING: splash. SERVER: the address screen, on first launch or when asked for.
 * UNREACHABLE / NOT_HUB: the address screen saying the hub stopped answering.
 * ONBOARDING: the hub isn't set up yet.
 * WHO / PROFILE (a TV only): "Who's watching?", and the name and picture asked for after a sign-in.
 */
enum class Phase { CHECKING, SERVER, UNREACHABLE, NOT_HUB, ONBOARDING, NEEDS_LOGIN, WHO, PROFILE, READY }

/** A picture a person can choose; the hub serves it at /avatars/<id>.png. */
data class AvatarChoice(val id: String, val name: String)

/** Waiting for someone at the app itself: nothing to load or retry until then. */
val NEEDS_APP = setOf(Phase.NEEDS_LOGIN, Phase.SERVER, Phase.ONBOARDING, Phase.WHO, Phase.PROFILE)

data class Toast(val id: Long, val text: String, val isError: Boolean)

sealed class SearchHit {
    abstract val id: String

    data class RoutineHit(val routine: Routine) : SearchHit() {
        override val id get() = "r:${routine.id}"
    }

    data class ControlHit(val ref: ControlRef) : SearchHit() {
        override val id get() = "c:${ref.id}"
    }
}

/** Everything the UI surfaces render. Immutable; the repository swaps it atomically. */
data class HomeState(
    val phase: Phase = Phase.CHECKING,
    val serverAddress: String = Prefs.DEFAULT_SERVER,
    val history: List<String> = emptyList(),
    /** Admin Edit Mode (remembered per device, like the web's sleek-edit-mode). */
    val editMode: Boolean = false,
    val hubId: String? = null,
    val session: StoredSession? = null,
    /** Everyone signed in on this TV (always empty on a phone, which has one person). */
    val people: List<StoredSession> = emptyList(),
    val avatars: List<AvatarChoice> = emptyList(),
    /** Every room without the mains plug, which lives in the top bar only (so no surface lists it). */
    val rooms: List<Room> = emptyList(),
    /** Every room as the hub sends it. */
    val allRooms: List<Room> = emptyList(),
    /** The mains power plug's switch, null when none is chosen. */
    val mains: Favourite? = null,
    val mainsState: MainsState = MainsState.CHECKING,
    /** When the mains plug went down, while [mainsState] is OUT. */
    val mainsDownSince: Long? = null,
    val houseName: String = "Home",
    val values: Map<String, Map<String, JsonValue>> = emptyMap(),
    val offline: Set<String> = emptySet(),
    val favourites: List<Favourite> = emptyList(),
    val routines: List<Routine> = emptyList(),
    val automations: List<Automation> = emptyList(),
    val appLocked: Boolean = false,
    val lockReason: String? = null,
    val setupIncomplete: Boolean = false,
    val aiAvailable: Boolean = false,
    val live: Boolean = false,
    /** A mains voltage problem in progress, from the live stream; null when fine or unknown. */
    val quality: QualityNow? = null,
    /** Pending one-time schedules, soonest first. */
    val schedules: List<Schedule> = emptyList(),
    val statusLoadedAt: Long? = null,
    val pending: Set<String> = emptySet(),
    val routineResult: Map<String, String> = emptyMap(),
    val toast: Toast? = null,
    val signingIn: Boolean = false,
    val loginError: String? = null,
    /** Waiting for an authenticator code after a correct password. */
    val twoFactor: TwoFactorStep? = null,
    /** Shown once after an authenticator is set up, before anything else. */
    val backupCodes: List<String>? = null,
) {
    val isAdmin: Boolean get() = session?.isAdmin == true

    /** Show the management features: an admin with Edit Mode on. */
    val editing: Boolean get() = isAdmin && editMode

    /** Away from home (or something else answered at the address). */
    val isAway: Boolean get() = phase == Phase.UNREACHABLE || phase == Phase.NOT_HUB

    /** Only the app itself can move on from here (sign in, pick a hub, set one up). */
    val needsApp: Boolean get() = phase in NEEDS_APP

    fun value(deviceId: String, code: String): JsonValue? = values[deviceId]?.get(code)

    /** true answering, false not answering, null not heard from yet. */
    fun reachable(deviceId: String): Boolean? = if (deviceId in offline) false else if (values.containsKey(deviceId)) true else null

    val mainsDevice: UiDevice? get() = mains?.let { m -> allRooms.firstNotNullOfOrNull { r -> r.devices.firstOrNull { it.id == m.deviceId } } }

    /** Only the superadmin may switch the mains plug off (anyone may turn it on). */
    val canSwitchMains: Boolean get() = Power.canSwitchMains(session?.username)

    fun onCount(room: Room): Int = room.devices.sumOf { d ->
        d.functions.count { Controls.countsAsOn(it, value(d.id, it.code)) }
    }

    val onCount: Int get() = rooms.sumOf { onCount(it) }

    /** Whether the count can be trusted (live stream, or a recent read). */
    val statusKnown: Boolean
        get() = live || (statusLoadedAt?.let { System.currentTimeMillis() - it < 5 * 60_000 } ?: false)

    /**
     * The group members All on / All off may switch: switches still on this hub, never
     * protected, super-protected, the panel lock, a locked room or Bluetooth.
     */
    fun groupTargets(members: List<Favourite>): List<Favourite> = members.filter { m ->
        val ref = findRef(m.deviceId, m.code) ?: return@filter false
        ref.fn.type == "Boolean" && !ref.fn.protected && !ref.fn.superProtected && !Controls.isChildLock(ref.fn) &&
            !ref.room.isBlocked && !ref.device.bluetooth
    }

    fun block(ref: ControlRef): Block = when {
        appLocked -> Block.APP_LOCKED
        setupIncomplete -> Block.SETUP
        ref.device.bluetooth -> Block.BLUETOOTH
        ref.room.isBlocked -> Block.ROOM_LOCKED
        ref.fn.superProtected -> Block.SUPER_PROTECTED
        (ref.fn.protected || Controls.isChildLock(ref.fn)) && !isAdmin -> Block.ADMIN_ONLY
        ref.device.id in offline -> Block.OFFLINE
        else -> Block.NONE
    }

    fun isPending(key: String) = key in pending

    fun findRef(deviceId: String, code: String): ControlRef? {
        for (room in rooms) {
            val device = room.devices.firstOrNull { it.id == deviceId } ?: continue
            val fn = device.functions.firstOrNull { it.code == code } ?: return null
            return ControlRef(room, device, fn)
        }
        return null
    }

    fun findRef(key: String): ControlRef? {
        val i = key.indexOf("::")
        if (i < 0) return null
        return findRef(key.substring(0, i), key.substring(i + 2))
    }

    val favouriteRefs: List<ControlRef>
        get() = favourites.mapNotNull { fav ->
            findRef(fav.deviceId, fav.code)?.takeIf { Controls.isListed(it.fn) && !it.device.bluetooth }
        }

    fun isFavourite(ref: ControlRef) = favourites.contains(Favourite(ref.device.id, ref.fn.code))

    /** Every listed control (Bluetooth panels can't be reached over the LAN). */
    val allControls: List<ControlRef>
        get() = rooms.flatMap { room ->
            room.devices.filter { !it.bluetooth }.flatMap { d ->
                d.functions.filter(Controls::isListed).map { ControlRef(room, d, it) }
            }
        }

    fun searchHits(query: String): List<SearchHit> {
        val tokens = query.lowercase().split(" ").filter { it.isNotBlank() }
        if (tokens.isEmpty()) return emptyList()
        fun matches(text: String): Boolean {
            val hay = text.lowercase()
            return tokens.all { it in hay }
        }
        val hits = mutableListOf<SearchHit>()
        routines.filter { matches("${it.name} routine scene") }.forEach { hits += SearchHit.RoutineHit(it) }
        for (ref in allControls) {
            if (matches("${ref.room.name} ${ref.device.name} ${ref.fn.name}")) hits += SearchHit.ControlHit(ref)
        }
        return hits.take(40)
    }

    /** Protected controls that are off (admin only, like the web's /api/protected). */
    val protectedOff: List<ControlRef>
        get() {
            if (!isAdmin) return emptyList()
            return rooms.flatMap { room ->
                room.devices.filter { !it.bluetooth }.flatMap { d ->
                    d.functions.filter { it.protected && it.type == "Boolean" && !Controls.isChildLock(it) }
                        .filter { values[d.id]?.containsKey(it.code) == true && value(d.id, it.code)?.bool != true }
                        .map { ControlRef(room, d, it) }
                }
            }
        }

    /** The control a Quick Settings favourite tile (slot 0..2) is bound to. */
    fun tileRef(slot: Int, prefs: Prefs): ControlRef? {
        prefs.tileBinding(slot)?.let { key -> findRef(key)?.let { return it } }
        return favouriteRefs.getOrNull(slot)
    }
}
