package com.chandrabindu.home.data

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.sse.EventSource
import org.json.JSONArray
import org.json.JSONObject
import com.chandrabindu.home.ui.sleek.hostOf
import java.util.concurrent.atomic.AtomicLong

/**
 * All state and actions, shared by every surface (app, Device Controls, Quick
 * Settings tiles, widget). Mirrors the macOS app's AppState.
 *
 * Live data is reference counted: a surface that is on screen calls [acquire]
 * and the repository keeps the SSE stream (or the 20s polling fallback) running
 * until the last one calls [release]. Surfaces that only need a one-off read
 * (widget, a tile tap) call [ensureFresh].
 *
 * Internal bookkeeping runs on the main thread; public suspend functions hop
 * there themselves, so they're safe to call from any coroutine.
 */
class HomeRepository(private val context: Context) {
    private val tv = Tv.isTv(context)
    val prefs = Prefs(context)
    private val secure = SecureStore(context)
    val cookieJar = PersistentCookieJar(secure)
    val servers = ServerStore(prefs, secure)
    val client = HubClient(servers.current ?: Prefs.DEFAULT_SERVER, cookieJar)

    private val _state = MutableStateFlow(HomeState(serverAddress = client.base))
    val state: StateFlow<HomeState> = _state.asStateFlow()
    val current: HomeState get() = _state.value

    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    // Home Drive only answers on the home Wi-Fi: the hub's LAN address once it has answered as our hub, else null.
    private val _lanBase = MutableStateFlow<String?>(null)
    val lanBase: StateFlow<String?> = _lanBase.asStateFlow()
    private val driveHttp = okhttp3.OkHttpClient.Builder().connectTimeout(5, java.util.concurrent.TimeUnit.SECONDS).readTimeout(60, java.util.concurrent.TimeUnit.SECONDS).build()
    val drive = DriveApi(driveHttp, { lanBase.value }, { client.token }, { withTimeoutOrNull(10_000) { lanBase.first { it != null } } })
    val places = DrivePlaces(context.applicationContext, scope, { PlacesOf(current.hubId, current.session?.username) }) { drive.places(it) }
    val share = ShareSession(context.applicationContext, ShareApi(driveHttp, { withTimeoutOrNull(10_000) { lanBase.first { it != null } } }, { client.token }), scope)
    private var lanJob: Job? = null

    /** Re-check the LAN address: on network change, after a hub check, and whenever Drive opens. */
    fun refreshLan() {
        lanJob?.cancel()
        _lanBase.value = null // never send a token to an address we haven't just verified
        lanJob = scope.launch {
            val hubId = current.hubId
            val lan = (client.probe() as? Probe.Hub)?.takeIf { it.meta.hubId == hubId }?.meta?.lanUrl
            _lanBase.value = lan?.let { HubClient.normalize(it) }?.let { Lan.pick(it, Lan.probe(driveHttp, it, hubId)) }
        }
    }

    private val watchers = mutableSetOf<String>()
    private var eventSource: EventSource? = null
    private var noLiveStream = false
    private var streamAttempt = 0
    private var pollJob: Job? = null
    private var retryJob: Job? = null
    private var stopJob: Job? = null
    private var reconnectJob: Job? = null
    private var checkJob: Deferred<Unit>? = null
    private var lastLoad = 0L
    private val toastIds = AtomicLong()

    /** A launcher shortcut's request, done by the app once the house is on screen. */
    val launch = MutableStateFlow<LaunchAction?>(null)

    /** The sign-in QR of a TV that was scanned, waiting for a yes or no here. */
    val linkRequest = MutableStateFlow<String?>(null)

    /** Last non-zero fan level per control, so a Device Controls tap restores it. */
    val lastLevel = mutableMapOf<String, String>()

    init {
        val hubId = servers.hubIdFor(client.base)
        _state.update { it.copy(history = servers.history, hubId = hubId, editMode = prefs.get(EDIT_MODE) == "1", phase = if (servers.current == null) Phase.SERVER else Phase.CHECKING) }
        // A TV asks who is watching first, every time it opens.
        if (!tv) servers.session(servers.sessionKey(client.base, hubId))?.let { saved ->
            client.token = saved.token
            _state.update { it.copy(session = saved) }
        }
        if (current.session != null) restoreCache()
    }

    // region Mains

    private val mainsWatch = MainsWatch()
    private var mainsTimer: Job? = null

    /** Re-reads the mains state after any change to its plug, and once more when the grace runs out. */
    private fun updateMains() {
        mainsTimer?.cancel()
        mainsTimer = null
        val s = current
        val m = s.mains
        val now = System.currentTimeMillis()
        val reach = m?.let { s.reachable(it.deviceId) }
        mainsWatch.observe(reach, now)
        val st = if (m == null) MainsState.CHECKING else mainsWatch.state(reach, s.value(m.deviceId, m.code)?.bool, now)
        val since = if (st == MainsState.OUT) mainsWatch.downSince else null
        if (st != s.mainsState || since != s.mainsDownSince) _state.update { it.copy(mainsState = st, mainsDownSince = since) }
        val at = mainsWatch.outAt
        if (st == MainsState.CHECKING && at != null) {
            mainsTimer = scope.launch {
                delay(maxOf(at - now, 0) + 50)
                updateMains()
            }
        }
    }

    /** Turns the mains plug on, or off for the superadmin (the hub refuses anyone else). */
    fun setMains(on: Boolean) {
        val m = current.mains ?: return
        if (!on && !current.canSwitchMains) return
        scope.launch {
            try {
                val cmd = JSONObject().put("code", m.code).put("value", on)
                client.send("/api/devices/${m.deviceId}/commands", body = JSONObject().put("commands", JSONArray().put(cmd)))
                _state.update { it.copy(values = it.values.with(m.deviceId, m.code, JsonValue.Bool(on))) }
                if (!current.live) refreshStatuses(listOf(m.deviceId))
            } catch (e: Exception) {
                handle(e)
            }
        }
    }

    /** While a readings sheet is open: the hub re-measures that plug every second for the next 6 s. */
    suspend fun watchReadings(deviceId: String) {
        main { runCatching { client.send("/api/devices/$deviceId/readings", timeoutSec = 10) } }
    }

    /** "Watch for power cuts": a foreground service holds the live stream so alerts arrive with the app closed. */
    val powerWatch = MutableStateFlow(prefs.get(POWER_WATCH) == "1")

    fun setPowerWatch(on: Boolean) {
        prefs.put(POWER_WATCH, if (on) "1" else null)
        powerWatch.value = on
    }

    init {
        // The mains state follows its plug's reachability and switch (declared above, as this runs at once).
        scope.launch {
            state.map { s -> s.mains?.let { m -> Triple(m, s.reachable(m.deviceId), s.value(m.deviceId, m.code)?.bool) } }
                .distinctUntilChanged().collect { updateMains() }
        }
    }

    // endregion

    /** Names and layout from the last successful load (values stay unknown until read). */
    private fun restoreCache() {
        try {
            val rooms = prefs.cachedRooms?.let { Parse.rooms(JSONObject(it)) } ?: return
            HourClock.h24 = rooms.hours24
            val favs = prefs.cachedFavourites?.let { Parse.favourites(JSONObject(it)) } ?: emptyList()
            _state.update {
                it.copy(
                    rooms = Power.withoutMains(rooms.rooms, rooms.mains?.deviceId), allRooms = rooms.rooms, mains = rooms.mains, houseName = rooms.houseName?.takeIf { n -> n.isNotBlank() } ?: it.houseName,
                    favourites = favs, setupIncomplete = !rooms.setupConfigured,
                )
            }
        } catch (_: Exception) {
        }
    }

    private suspend fun <T> main(block: suspend () -> T): T = withContext(Dispatchers.Main.immediate) { block() }

    // region Lifecycle

    val isWatched: Boolean get() = watchers.isNotEmpty()

    /** A surface became visible: keep data live while it is. */
    fun acquire(tag: String) {
        val wasEmpty = watchers.isEmpty()
        watchers += tag
        stopJob?.cancel()
        stopJob = null
        val s = current
        when (s.phase) {
            Phase.READY -> {
                if (eventSource == null && !noLiveStream) startEvents()
                startPolling()
                if (wasEmpty && System.currentTimeMillis() - lastLoad > 20_000) scope.launch { reloadQuietly() }
            }
            in NEEDS_APP -> Unit
            else -> reconnect()
        }
        if (s.isAway) scheduleRetry()
    }

    fun release(tag: String) {
        watchers -= tag
        if (watchers.isNotEmpty()) return
        stopJob?.cancel()
        stopJob = scope.launch {
            delay(15_000)
            if (watchers.isEmpty()) {
                stopEvents()
                pollJob?.cancel()
                retryJob?.cancel()
                retryJob = null
            }
        }
    }

    fun reconnect() {
        scope.launch { checkAndLoad() }
    }

    /** Called when the network changes (Wi-Fi joined). */
    fun onNetworkAvailable() {
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(1_500) // let DHCP settle
            refreshLan()
            val s = current
            when {
                s.phase != Phase.READY || (isWatched && !s.live && !noLiveStream) -> checkAndLoad()
                // Nothing on screen: a cheap knock tells the widget and tiles whether we just left home.
                !isWatched && client.ping() != Reachability.OK -> goUnreachable(notHub = false)
            }
        }
    }

    /** For one-shot surfaces: make sure state is loaded and reasonably fresh. */
    suspend fun ensureFresh(maxAgeMs: Long = 30_000) = main {
        val s = current
        val fresh = s.phase == Phase.READY &&
            (s.live || (s.statusLoadedAt?.let { System.currentTimeMillis() - it < maxAgeMs } ?: false))
        if (!fresh && s.phase !in NEEDS_APP) checkAndLoad()
    }

    /** Ping, load, and start live updates. Concurrent callers share one run. */
    suspend fun checkAndLoad() = main {
        checkJob?.takeIf { it.isActive }?.let { return@main it.await() }
        val job = scope.async { doCheckAndLoad() }
        checkJob = job
        job.await()
    }

    private suspend fun doCheckAndLoad() {
        if (servers.current == null || current.phase == Phase.SERVER) return
        // Someone is choosing, typing a code or a name: a network change must not take that screen away.
        if (tv && current.phase in setOf(Phase.WHO, Phase.PROFILE, Phase.NEEDS_LOGIN)) return
        // While away, keep saying so until a knock actually succeeds (no "Connecting…" flicker).
        if (current.phase != Phase.READY && !current.isAway) _state.update { it.copy(phase = Phase.CHECKING) }
        var probe = client.probe()
        if (probe == Probe.Unreachable && !current.isAway) {
            // A freshly started process (or a just-joined network) can fail its first
            // connection, and one slow request is not a lost hub: knock once more first.
            delay(1_500)
            probe = client.probe()
        }
        when (probe) {
            Probe.Unreachable -> return goUnreachable(notHub = false)
            Probe.NotHub -> return goUnreachable(notHub = true)
            is Probe.Hub -> route(probe.meta)
        }
    }

    private fun key() = servers.sessionKey(client.base, current.hubId)

    /**
     * The hub at the current address answered: pick its own session (by hub id, so a
     * different hub at the same address never gets this one's token), then onboarding,
     * sign-in or the house.
     */
    private suspend fun route(meta: HubMeta) {
        retryJob?.cancel()
        retryJob = null
        val address = client.base
        servers.setHubId(address, meta.hubId)
        val saved = meta.hubId?.let { servers.adopt(address, it) } ?: servers.session(servers.sessionKey(address, null))
        val people = if (tv) servers.people(servers.sessionKey(address, meta.hubId)) else emptyList()
        // On a TV only the person picked since it opened, and never on another hub.
        val session = if (tv) people.firstOrNull { it.token == current.session?.token } else saved
        if (meta.hubId != current.hubId || session?.token != client.token) {
            stopEvents()
            pollJob?.cancel()
            noLiveStream = false
            if (meta.hubId != current.hubId) resetHouse()
        }
        client.token = session?.token
        _state.update { it.copy(session = session, hubId = meta.hubId, people = people) }
        refreshLan()
        when {
            !meta.onboarded -> return _state.update { it.copy(phase = Phase.ONBOARDING) }
            session == null -> return _state.update { it.copy(phase = if (people.isEmpty()) Phase.NEEDS_LOGIN else Phase.WHO) }
        }
        try {
            loadAll()
            _state.update { it.copy(phase = Phase.READY) }
            describeTv()
            if (isWatched) {
                if (eventSource == null) {
                    noLiveStream = false
                    startEvents()
                }
                // No live stream after a moment (hub without the gateway)? Read states directly.
                delay(1_500)
                if (!current.live) refreshStatuses()
                startPolling()
            } else if (!current.live) {
                refreshStatuses()
            }
        } catch (e: HubException.Unauthorized) {
            expireSession()
        } catch (e: HubException) {
            goUnreachable(notHub = false)
        }
    }

    private fun goUnreachable(notHub: Boolean) {
        _state.update { it.copy(phase = if (notHub) Phase.NOT_HUB else Phase.UNREACHABLE, live = false) }
        stopEvents()
        pollJob?.cancel()
        scheduleRetry()
    }

    /** Keep knocking quietly every 20s while away and something is on screen. */
    private fun scheduleRetry() {
        if (retryJob?.isActive == true || !isWatched) return
        retryJob = scope.launch {
            while (isActive) {
                delay(20_000)
                if (!current.isAway || !isWatched) break
                if (client.ping() == Reachability.OK) {
                    retryJob = null
                    checkAndLoad()
                    return@launch
                }
            }
            retryJob = null
        }
    }

    // endregion

    // region Loading

    private suspend fun loadAll() {
        val roomsJson = client.get("/api/rooms")
        val rooms = Parse.rooms(roomsJson)
        prefs.cachedRooms = roomsJson.toString()
        // The hub reads roles live: a role changed by an admin shows here without a sign-out.
        SettingsLogic.liveRole(current.session, roomsJson)?.let { session ->
            keep(session)
            _state.update { it.copy(session = session) }
        }
        val favs = scope.async {
            runCatching {
                val o = client.get("/api/favourites")
                prefs.cachedFavourites = o.toString()
                Parse.favourites(o)
            }.getOrNull()
        }
        val routines = scope.async { runCatching { Parse.routines(client.get("/api/routines")) }.getOrNull() }
        val autos = scope.async { runCatching { Parse.automations(client.get("/api/automations")) }.getOrNull() }
        val f = favs.await()
        val r = routines.await()
        val a = autos.await()
        HourClock.h24 = rooms.hours24
        _state.update { s ->
            s.copy(
                rooms = Power.withoutMains(rooms.rooms, rooms.mains?.deviceId),
                allRooms = rooms.rooms,
                mains = rooms.mains,
                houseName = rooms.houseName?.takeIf { it.isNotBlank() } ?: s.houseName,
                appLocked = rooms.locked,
                lockReason = rooms.lockReason,
                setupIncomplete = !rooms.setupConfigured,
                aiAvailable = rooms.aiAvailable,
                favourites = f ?: s.favourites,
                routines = r ?: s.routines,
                automations = a ?: s.automations,
            )
        }
        lastLoad = System.currentTimeMillis()
    }

    suspend fun reloadQuietly() = main {
        try {
            loadAll()
        } catch (e: Exception) {
            handle(e)
        }
    }

    /** Direct status reads (used when the hub has no live event stream). */
    suspend fun refreshStatuses(only: List<String>? = null) = main {
        val targets = only ?: current.allRooms.flatMap { it.devices }.filter { !it.bluetooth && !roomBlocked(it.id) }.map { it.id }
        // A few at a time: without the gateway each read is a LAN round trip on the hub.
        for (chunk in targets.chunked(4)) {
            val results = chunk.map { id ->
                scope.async {
                    id to runCatching { Parse.status(client.get("/api/devices/$id/status", timeoutSec = 20)) }
                }
            }.awaitAll()
            if (results.any { (it.second.exceptionOrNull() as? HubException.Unauthorized) != null }) {
                expireSession()
                return@main
            }
            _state.update { s ->
                val values = s.values.toMutableMap()
                val offline = s.offline.toMutableSet()
                for ((id, r) in results) {
                    val map = r.getOrNull()
                    if (map != null) {
                        values[id] = map
                        offline -= id
                    } else if ((r.exceptionOrNull() as? HubException.Server)?.code != 423) {
                        offline += id
                    }
                }
                s.copy(values = values, offline = offline)
            }
        }
        _state.update { it.copy(statusLoadedAt = System.currentTimeMillis()) }
    }

    private fun roomBlocked(deviceId: String) =
        current.rooms.firstOrNull { r -> r.devices.any { it.id == deviceId } }?.isBlocked == true

    /** Make sure one device's state is known (before a widget/tile toggles it). */
    suspend fun ensureDeviceStatus(deviceId: String) = main {
        if (current.live && current.values.containsKey(deviceId)) return@main
        refreshStatuses(listOf(deviceId))
    }

    private fun startPolling() {
        pollJob?.cancel()
        if (current.live || current.phase != Phase.READY || !isWatched) return
        pollJob = scope.launch {
            while (isActive) {
                delay(20_000)
                if (!isWatched || current.live || current.phase != Phase.READY) return@launch
                refreshStatuses()
            }
        }
    }

    // endregion

    // region Live events

    private fun startEvents() {
        if (eventSource != null || current.session == null) return
        var source: EventSource? = null
        source = client.openEvents(object : HubClient.StreamHandler {
            override fun onOpen() = Unit
            override fun onEvent(name: String, data: String) {
                scope.launch { if (eventSource === source) handleEvent(name, data) }
            }

            override fun onClosed(code: Int?) {
                // Ignore streams we already replaced or stopped on purpose.
                scope.launch { if (eventSource === source) streamClosed(code) }
            }
        })
        eventSource = source
    }

    private fun stopEvents() {
        eventSource?.cancel()
        eventSource = null
        _state.update { it.copy(live = false, quality = null) }
    }

    private suspend fun streamClosed(code: Int?) {
        eventSource = null
        // A voltage problem is unknown until the stream is back.
        _state.update { it.copy(live = false, quality = null) }
        if (code == 401) return expireSession()
        if (!isWatched || current.phase != Phase.READY) return
        // 204: no device gateway, or one that is just restarting. Read states directly and ask again later.
        noLiveStream = code == 204
        val attempt = ++streamAttempt
        startPolling()
        delay(if (noLiveStream) 60_000 else 5_000)
        if (attempt != streamAttempt) return
        noLiveStream = false
        if (!isWatched || eventSource != null || current.phase != Phase.READY) return
        // A dropped stream usually means the network changed. Reconnect (with the token)
        // only when our own hub answers; anything else goes through the full check.
        if (sameHub(client.probe(), current.hubId)) startEvents() else checkAndLoad()
    }

    private fun handleEvent(name: String, data: String) {
        val o = try {
            JSONObject(data)
        } catch (_: Exception) {
            JSONObject()
        }
        when (name) {
            "snapshot" -> {
                val devices = o.optJSONArray("devices") ?: JSONArray()
                _state.update { s ->
                    val values = s.values.toMutableMap()
                    val offline = s.offline.toMutableSet()
                    for (i in 0 until devices.length()) {
                        val d = devices.optJSONObject(i) ?: continue
                        val id = d.optString("id")
                        d.optJSONObject("status")?.let { values[id] = Parse.statusMap(it) }
                        if (d.optBoolean("connected", false)) offline -= id else offline += id
                    }
                    s.copy(values = values, offline = offline, live = true, statusLoadedAt = System.currentTimeMillis(), quality = Quality.parseNow(o.optJSONObject("quality")))
                }
                pollJob?.cancel()
            }
            "change" -> {
                val deviceId = o.optString("deviceId")
                val code = o.optString("code")
                if (deviceId.isEmpty() || code.isEmpty()) return
                val v = JsonValue.of(o.opt("value"))
                _state.update { s -> s.copy(values = s.values.with(deviceId, code, v), offline = s.offline - deviceId) }
            }
            "state" -> {
                val deviceId = o.optString("deviceId")
                val connected = o.optBoolean("connected", false)
                _state.update { s -> s.copy(offline = if (connected) s.offline - deviceId else s.offline + deviceId) }
            }
            "quality" -> _state.update { it.copy(quality = Quality.parseNow(o)) }
            "lock" -> _state.update { it.copy(appLocked = true, lockReason = o.optString("reason").ifEmpty { null }) }
            "unlock" -> _state.update { it.copy(appLocked = false, lockReason = null) }
        }
    }

    // endregion

    // region Account

    suspend fun signIn(username: String, password: String) = main {
        _state.update { it.copy(signingIn = true, loginError = null) }
        try {
            val r = client.send("/api/auth/login", body = JSONObject().put("username", username).put("password", password))
            val step = TwoFactorStep.of(r)
            if (step != null) _state.update { it.copy(signingIn = false, twoFactor = step) } else adoptSession(r, username)
        } catch (e: HubException.Unauthorized) {
            _state.update { it.copy(signingIn = false, loginError = "Wrong username or password.") }
        } catch (e: HubException.Server) {
            _state.update { it.copy(signingIn = false, loginError = e.message) }
        } catch (e: Exception) {
            _state.update { it.copy(signingIn = false, loginError = "Can't reach your home hub.") }
        }
    }

    /** A pairing code from a signed-in phone or the web; no two-factor step, the minting session already passed it. */
    suspend fun signInWithCode(code: String) = main {
        _state.update { it.copy(signingIn = true, loginError = null) }
        try {
            adoptSession(client.send("/api/pairing/token", body = Pairing.body(code)), "")
        } catch (e: HubException.Unauthorized) {
            _state.update { it.copy(signingIn = false, loginError = Pairing.error(401, null)) }
        } catch (e: HubException.Server) {
            _state.update { it.copy(signingIn = false, loginError = Pairing.error(e.code, e.message)) }
        } catch (e: Exception) {
            _state.update { it.copy(signingIn = false, loginError = "Can't reach your home hub.") }
        }
    }

    /** The authenticator code (or a backup code). Returns an error to show, or null when signed in. */
    suspend fun verifyTwoFactor(code: String): String? = main {
        val step = current.twoFactor ?: return@main "Sign in again."
        try {
            val r = client.send("/api/auth/2fa", body = JSONObject().put("challenge", step.challenge).put("code", code))
            _state.update { it.copy(twoFactor = null, backupCodes = TwoFactorStep.backupCodes(r)) }
            adoptSession(r, current.session?.username ?: "")
            null
        } catch (e: HubException.Unauthorized) {
            _state.update { it.copy(twoFactor = null, loginError = "That took too long. Sign in again.") }
            null
        } catch (e: HubException.Server) {
            e.message
        } catch (e: Exception) {
            "Can't reach your home hub."
        }
    }

    fun cancelTwoFactor() = _state.update { it.copy(twoFactor = null) }
    fun backupCodesSaved() = _state.update { it.copy(backupCodes = null) }

    private suspend fun adoptSession(r: JSONObject, username: String) {
        val token = r.optString("token")
        if (token.isEmpty()) throw HubException.BadResponse()
        val session = StoredSession(token, r.optString("username", username), r.optString("role", "user"))
        if (tv) return adoptPerson(session)
        servers.setSession(key(), session)
        client.token = token
        _state.update { it.copy(session = session, signingIn = false) }
        reconnect() // not the sign-in screen's scope, which ends when the house loads
    }

    /** A fresh token for this device (after a password change or an authenticator change). */
    fun replaceToken(token: String) {
        val session = current.session?.copy(token = token) ?: return
        keep(session)
        client.token = token
        _state.update { it.copy(session = session) }
    }

    suspend fun changePassword(currentPassword: String, newPassword: String): String? = main {
        try {
            client.changePassword(currentPassword, newPassword)?.let(::replaceToken)
            null
        } catch (e: Exception) {
            if (e is HubException.Unreachable) reconnect()
            if (e is HubException.Unauthorized) expireSession()
            e.message ?: "Something went wrong."
        }
    }

    /**
     * A hub call whose answer the screen needs; session and connection loss are handled as in [write].
     * [signOutOn401] off for /api/auth/2fa, where a 401 means only that the code step expired.
     */
    suspend fun call(path: String, method: String = "POST", body: JSONObject? = null, timeoutSec: Long = 25, signOutOn401: Boolean = true): Result<JSONObject> = main {
        try {
            Result.success(client.send(path, method, body, timeoutSec))
        } catch (e: Exception) {
            when (e) {
                is HubException.Unauthorized -> if (signOutOn401) expireSession()
                is HubException.Unreachable -> reconnect()
            }
            Result.failure(e)
        }
    }

    /** Reloads the house after a change made through [call]. */
    suspend fun reload() = main { runCatching { loadAll() } }

    fun signOut() {
        lanJob?.cancel()
        _lanBase.value = null
        val token = client.token
        if (token != null) scope.launch { runCatching { client.send("/api/auth/logout") } }
        clearSession()
        _state.update { it.copy(phase = signedOutPhase(), loginError = null) }
    }

    private fun signedOutPhase() = if (current.people.isEmpty()) Phase.NEEDS_LOGIN else Phase.WHO

    /** For screens calling the hub directly: a 401 there means the session is gone. */
    fun sessionExpired() = expireSession()

    private fun expireSession() {
        if (tv) return expirePerson()
        clearSession()
        _state.update { it.copy(phase = Phase.NEEDS_LOGIN, loginError = "Your session ended. Please sign in again.") }
    }

    /** [forget] off: they stop watching but stay signed in on this TV. */
    private fun clearSession(forget: Boolean = true) {
        // Never let a queued upload go out later with the next person's token.
        DriveUploads.cancelAll()
        share.leave()
        stopEvents()
        pollJob?.cancel()
        noLiveStream = false
        checkJob?.cancel()
        if (forget) current.session?.let { if (tv) servers.removePerson(key(), it.token) else servers.setSession(key(), null) }
        client.token = null
        cookieJar.clear()
        resetHouse()
        _state.update { it.copy(session = null, people = if (tv) servers.people(key()) else it.people) }
    }

    private fun keep(session: StoredSession) {
        if (!tv) return servers.setSession(key(), session)
        servers.savePerson(key(), session)
        _state.update { it.copy(people = servers.people(key())) }
    }

    // region Several people on one TV

    /** "Who's watching?": this one. */
    fun pick(username: String) {
        val p = current.people.firstOrNull { it.username == username } ?: return
        enter(p, ask = false)
    }

    private suspend fun adoptPerson(p: StoredSession) {
        // Their last sign-in here would stay in their list of linked devices for a year.
        current.people.firstOrNull { it.username.equals(p.username, true) }?.let { old ->
            client.token = old.token
            withTimeoutOrNull(3_000) { runCatching { client.send("/api/auth/logout") } }
        }
        enter(p, ask = true)
    }

    /** This person watches now. The name and picture are asked for after every sign-in, and for as long as either is missing. */
    private fun enter(person: StoredSession, ask: Boolean) {
        val p = person.copy(usedAt = System.currentTimeMillis())
        client.token = p.token
        keep(p)
        val known = !ask && p.name != null && p.avatar != null
        _state.update { it.copy(session = p, signingIn = false, loginError = null, phase = if (known) Phase.CHECKING else it.phase) }
        if (known) reconnect()
        scope.launch {
            val mine = try {
                client.get("/api/profile", timeoutSec = 8)
            } catch (e: HubException.Unauthorized) {
                if (current.session?.token == p.token) expireSession()
                return@launch
            } catch (_: Exception) {
                null // an older hub without profiles, or none at all: the house's own check says so
            }
            if (current.session?.token != p.token) return@launch
            val avatars = mine?.optJSONArray("avatars")
            if (mine != null && avatars != null) {
                val name = mine.text("name")
                val avatar = mine.text("avatar")
                // The role may have been read live meanwhile.
                val now = (current.session ?: p).copy(name = name, avatar = avatar)
                keep(now)
                _state.update {
                    it.copy(session = now, avatars = (0 until avatars.length()).mapNotNull { i -> avatars.optJSONObject(i)?.let { a -> AvatarChoice(a.optString("id"), a.optString("name")) } })
                }
                if (!known && (ask || name == null || avatar == null)) return@launch _state.update { it.copy(phase = Phase.PROFILE) }
            }
            if (!known) open()
        }
    }

    private fun JSONObject.text(key: String) = if (isNull(key)) null else optString(key).ifEmpty { null }

    private fun open() {
        _state.update { it.copy(phase = Phase.CHECKING) }
        reconnect()
    }

    /** Saves a new name, picture or time format on the hub, for every TV. Returns an error to show, or null. */
    suspend fun saveProfile(name: String? = null, avatar: String? = null, hours24: Boolean? = null): String? = main {
        val token = client.token
        try {
            client.send("/api/profile", "PUT", JSONObject().putOpt("name", name).putOpt("avatar", avatar).putOpt("timeFormat", hours24?.let { if (it) "24" else "12" }))
            val s = current.session?.takeIf { it.token == token } ?: return@main null
            hours24?.let { HourClock.h24 = it }
            val now = s.copy(name = name ?: s.name, avatar = avatar ?: s.avatar)
            keep(now)
            _state.update { it.copy(session = now) }
            if (current.phase == Phase.PROFILE) open()
            null
        } catch (e: Exception) {
            if (e is HubException.Unauthorized) expireSession()
            e.message ?: "Something went wrong."
        }
    }

    /** Back to "Who's watching?". Nobody is signed out. */
    fun switchUser() {
        clearSession(forget = false)
        _state.update { it.copy(phase = signedOutPhase(), loginError = null) }
    }

    fun addUser() = _state.update { it.copy(phase = Phase.NEEDS_LOGIN, loginError = null) }
    fun cancelAddUser() = _state.update { it.copy(phase = signedOutPhase(), loginError = null) }

    private var hiddenAt = 0L

    fun appHidden() {
        hiddenAt = System.currentTimeMillis()
    }

    /** The app came back: ask who is watching when it was opened anew, or was away for half an hour. */
    fun appShown(opened: Boolean) {
        if (!tv || current.session == null) return
        if (opened || (hiddenAt > 0 && System.currentTimeMillis() - hiddenAt >= ASK_AGAIN_MS)) switchUser()
    }

    /** Checks first: a late 401 for whoever watched before must not sign out the one watching now. */
    private fun expirePerson() {
        val p = current.session ?: return
        scope.launch {
            val gone = runCatching { client.get("/api/profile", timeoutSec = 8) }.exceptionOrNull() is HubException.Unauthorized
            if (!gone || current.session?.token != p.token) return@launch
            clearSession()
            _state.update {
                it.copy(phase = signedOutPhase(), loginError = if (it.people.isEmpty()) "Your session ended. Please sign in again." else "${p.label}'s session ended. Add them again with a new code.")
            }
        }
    }

    private fun tvModel(): String {
        val maker = android.os.Build.MANUFACTURER.replaceFirstChar(Char::uppercase)
        return android.os.Build.MODEL.let { if (it.startsWith(maker, true)) it else "$maker $it" }
    }

    /**
     * On a TV's sign-in screen, for as long as it shows: [show] gets the squares of the QR to draw, or null while there is none. Once a
     * phone has approved it, signs in with the pairing code the hub hands over; a new QR follows if that fails.
     */
    suspend fun linkByQr(show: (List<String>?) -> Unit) {
        while (true) {
            try {
                val r = client.send("/api/pairing/request", body = JSONObject().put("client", "android-tv").put("model", tvModel()).put("hub", client.base), timeoutSec = 8)
                val secret = JSONObject().put("secret", r.getString("secret"))
                show(LinkQr.rows(r))
                var a: JSONObject
                do {
                    delay(LinkQr.POLL_MS)
                    // A lost answer is asked for again.
                    a = try { client.send("/api/pairing/request/poll", body = secret, timeoutSec = 8) } catch (_: HubException) { JSONObject().put("state", "waiting") }
                } while (a.optString("state") == "waiting")
                if (a.optString("state") == "approved") signInWithCode(a.getString("code"))
            } catch (e: HubException) {
                show(null)
                // A hub from before this has only codes to type.
                if (e is HubException.Server && e.code == 404) return
                delay(LinkQr.RETRY_MS)
            }
        }
    }

    /** Tells the hub which TV this is, so its person can tell it apart in their list of linked devices on the web. */
    fun describeTv() {
        if (!tv) return
        val room = TvRoomPref.get(context, current.hubId)?.let { id -> current.allRooms.firstOrNull { it.id == id }?.name }.orEmpty()
        // Refused for a password sign-in from before, which is in no list.
        scope.launch { runCatching { client.send("/api/pairing/devices", "PUT", JSONObject().put("client", "android-tv").put("model", tvModel()).put("room", room)) } }
    }

    // endregion

    /** Forget the house on screen (another hub, or signed out); stored sessions stay. */
    private fun resetHouse() {
        lanJob?.cancel()
        _lanBase.value = null
        prefs.clearCache()
        _state.update {
            it.copy(
                rooms = emptyList(), allRooms = emptyList(), mains = null, values = emptyMap(), offline = emptySet(),
                favourites = emptyList(), routines = emptyList(), automations = emptyList(),
                statusLoadedAt = null, live = false, pending = emptySet(), houseName = "Home", quality = null, schedules = emptyList(),
            )
        }
    }

    /** Settings > Hub address, or "Change" on sign-in: open the address screen on purpose. */
    fun showServerScreen() {
        stopEvents()
        pollJob?.cancel()
        retryJob?.cancel()
        _state.update { it.copy(phase = Phase.SERVER, history = servers.history) }
    }

    /** Back from the address screen without changing anything (there is a hub to go back to). */
    fun cancelServerScreen() {
        if (servers.current == null) return
        _state.update { it.copy(phase = Phase.CHECKING) }
        reconnect()
    }

    /**
     * Connect to an address from the address screen. It must answer as a Chandrabindu hub
     * first; then it becomes the current address and goes to the top of the history.
     * Returns an error to show, or null.
     */
    suspend fun connect(address: String): String? = main {
        val normalized = HubClient.normalize(address)
        when (val p = client.probe(normalized)) {
            Probe.Unreachable -> "Can't reach ${hostOf(normalized)}. Check the address, and that this phone is on your home Wi-Fi."
            Probe.NotHub -> "Something answered at ${hostOf(normalized)}, but it isn't your home hub."
            is Probe.Hub -> {
                servers.remember(normalized)
                if (normalized != client.base) {
                    stopEvents()
                    pollJob?.cancel()
                    client.setBase(normalized)
                }
                _state.update { it.copy(serverAddress = normalized, history = servers.history, phase = Phase.CHECKING) }
                // On the repository's scope: the address screen (and its scope) goes away with CHECKING.
                scope.launch { route(p.meta) }
                null
            }
        }
    }

    fun forgetServer(address: String) {
        servers.forget(address)
        _state.update { it.copy(history = servers.history) }
    }

    // region Onboarding (OnboardingWizard.tsx)

    /** Step 1: name the home and set the admin password; the hub signs this phone in. */
    suspend fun onboard(password: String, confirm: String, houseName: String): String? = main {
        if (password.length < 4) return@main "Password must be at least 4 characters"
        if (password != confirm) return@main "Passwords don't match"
        try {
            val r = client.send("/api/onboarding/password", body = JSONObject().put("password", password).put("houseName", houseName.trim()))
            val token = r.optString("token")
            if (token.isEmpty()) return@main "Your hub is too old to set up from the app. Update it, or set it up in a browser."
            val s = StoredSession(token, "admin", "admin")
            servers.setSession(key(), s)
            client.token = token
            _state.update { it.copy(session = s) }
            null
        } catch (e: Exception) {
            e.message ?: "Couldn't set up the hub."
        }
    }

    /** Step 2: Tuya cloud credentials and the first sync (the optional AI key never blocks it). */
    suspend fun onboardSync(accessId: String, secret: String, baseUrl: String, aiKey: String): String? = main {
        if (aiKey.isNotBlank()) runCatching { client.send("/api/insights/config", "PUT", JSONObject().put("apiKey", aiKey.trim())) }
        try {
            client.send(
                "/api/sync", timeoutSec = 120,
                body = JSONObject().put("accessId", accessId.trim()).put("accessSecret", secret.trim()).put("baseUrl", baseUrl),
            )
            finishOnboarding()
            null
        } catch (e: Exception) {
            "${e.message ?: "Sync failed"}. You can skip and add devices later in Settings."
        }
    }

    fun finishOnboarding() {
        _state.update { it.copy(phase = Phase.CHECKING) }
        reconnect()
    }

    // endregion

    // endregion

    // region Actions

    /** The one-tap value: toggle a switch, step a fan, flip a dimmer off/full. */
    fun primaryValue(ref: ControlRef): JsonValue? {
        val current = current.value(ref.device.id, ref.fn.code)
        return when (ref.fn.type) {
            "Boolean" -> JsonValue.Bool(current?.bool != true)
            "Enum" -> {
                val options = ref.fn.range
                if (options.isEmpty()) return null
                val i = options.indexOf(current?.string ?: "")
                JsonValue.Str(options[(i + 1) % options.size])
            }
            "Integer" -> {
                val low = ref.fn.min ?: 0.0
                val high = ref.fn.max ?: 100.0
                JsonValue.Num(if (Controls.isOn(ref.fn, current)) low else high)
            }
            else -> null
        }
    }

    fun primaryAction(ref: ControlRef) {
        val v = primaryValue(ref) ?: return
        setValue(ref, v)
    }

    fun setValue(ref: ControlRef, value: JsonValue) {
        scope.launch { setValueNow(ref, value) }
    }

    /** Sends one command (optimistically). Returns true when the hub accepted it. */
    suspend fun setValueNow(ref: ControlRef, value: JsonValue): Boolean = main {
        if (current.block(ref) != Block.NONE) return@main false
        val deviceId = ref.device.id
        val code = ref.fn.code
        val previous = current.value(deviceId, code)
        if (ref.fn.type == "Enum" && Controls.isOn(ref.fn, value)) lastLevel[ref.id] = value.string
        _state.update { it.copy(values = it.values.with(deviceId, code, value), pending = it.pending + ref.id) }
        try {
            val cmd = JSONObject().put("code", code).put("value", value.json)
            client.send("/api/devices/$deviceId/commands", body = JSONObject().put("commands", JSONArray().put(cmd)))
            if (!current.live) {
                delay(700)
                refreshStatuses(listOf(deviceId))
            }
            true
        } catch (e: Exception) {
            _state.update { s ->
                s.copy(values = if (previous != null) s.values.with(deviceId, code, previous) else s.values)
            }
            handle(e)
            false
        } finally {
            _state.update { it.copy(pending = it.pending - ref.id) }
        }
    }

    /** Turn off every plain switch that is on in a room (never protected ones or locks). */
    fun turnOffRoom(room: Room) {
        val s = current
        if (s.appLocked || s.setupIncomplete || room.isBlocked) return
        for (device in room.devices) {
            if (device.bluetooth || device.id in s.offline) continue
            val fns = device.functions.filter {
                it.type == "Boolean" && !it.protected && !it.superProtected &&
                    !Controls.isChildLock(it) && s.value(device.id, it.code)?.bool == true
            }
            if (fns.isEmpty()) continue
            val id = device.id
            _state.update { st -> st.copy(values = fns.fold(st.values) { v, f -> v.with(id, f.code, JsonValue.Bool(false)) }) }
            scope.launch {
                try {
                    val cmds = JSONArray()
                    fns.forEach { cmds.put(JSONObject().put("code", it.code).put("value", false)) }
                    client.send("/api/devices/$id/commands", body = JSONObject().put("commands", cmds))
                } catch (e: Exception) {
                    _state.update { st -> st.copy(values = fns.fold(st.values) { v, f -> v.with(id, f.code, JsonValue.Bool(true)) }) }
                    handle(e)
                }
                if (!current.live) refreshStatuses(listOf(id))
            }
        }
    }

    fun master(on: Boolean) {
        scope.launch { masterNow(on) }
    }

    suspend fun masterNow(on: Boolean): Counts? = main {
        _state.update { it.copy(pending = it.pending + "master") }
        try {
            val r = Parse.counts(client.send("/api/master", body = JSONObject().put("on", on), timeoutSec = 180))
            var message = "All ${if (on) "on" else "off"}: ${r.ok} switched"
            if (r.failed > 0) message += ", ${r.failed} failed"
            show(message, error = r.failed > 0)
            if (!current.live) refreshStatuses()
            r
        } catch (e: Exception) {
            handle(e)
            null
        } finally {
            _state.update { it.copy(pending = it.pending - "master") }
        }
    }

    /** [announce]: also say the result in a toast (run from a shortcut, not its card). */
    fun run(routine: Routine, announce: Boolean = false) {
        val s = current
        if (s.appLocked || s.setupIncomplete) return
        val key = "routine:${routine.id}"
        _state.update { it.copy(pending = it.pending + key) }
        scope.launch {
            try {
                val r = Parse.counts(client.send("/api/routines/${routine.id}/run", timeoutSec = 180))
                val bits = mutableListOf("${r.ok} done")
                if (r.failed > 0) bits += "${r.failed} failed"
                if (r.ignoredLocked > 0) bits += "${r.ignoredLocked} locked"
                flashRoutine(routine.id, bits.joinToString(" · "))
                if (announce) show("${routine.name}: ${bits.joinToString(" · ")}", error = r.failed > 0)
                if (!current.live) refreshStatuses()
            } catch (e: Exception) {
                flashRoutine(routine.id, "Failed")
                handle(e)
            } finally {
                _state.update { it.copy(pending = it.pending - key) }
            }
        }
    }

    private fun flashRoutine(id: String, text: String) {
        _state.update { it.copy(routineResult = it.routineResult + (id to text)) }
        scope.launch {
            delay(3_000)
            if (current.routineResult[id] == text) _state.update { it.copy(routineResult = it.routineResult - id) }
        }
    }

    /** Unlock a password-locked room for this session. Returns an error message, or null. */
    suspend fun unlockRoom(room: Room, password: String): String? = scope.async {
        // Runs in the repository's scope: the password screen leaves composition as soon as
        // the room reads as unlocked, and that must not cancel the follow-up status read.
        try {
            client.send("/api/rooms/${room.id}/unlock", body = JSONObject().put("password", password))
            reloadQuietly()
            // Read the room's states now: a live snapshot taken while it was locked doesn't include them.
            refreshStatuses(room.devices.filter { !it.bluetooth }.map { it.id })
            null
        } catch (e: HubException.Server) {
            e.message
        } catch (e: Exception) {
            handle(e)
            "Couldn't unlock the room."
        }
    }.await()

    fun toggleAutomation(automation: Automation) {
        if (!current.isAdmin) return
        val enabled = !automation.enabled
        fun set(v: Boolean) = _state.update { s ->
            s.copy(automations = s.automations.map { if (it.id == automation.id) it.copy(enabled = v) else it })
        }
        set(enabled)
        scope.launch {
            try {
                client.send("/api/automations/${automation.id}", "PUT", JSONObject().put("enabled", enabled))
            } catch (e: Exception) {
                set(!enabled)
                handle(e)
            }
        }
    }

    fun toggleFavourite(ref: ControlRef, announce: Boolean = true) {
        val fav = Favourite(ref.device.id, ref.fn.code)
        val make = !current.isFavourite(ref)
        fun apply(add: Boolean) = _state.update { s ->
            s.copy(favourites = if (add) (s.favourites - fav) + fav else s.favourites - fav)
        }
        apply(make)
        if (announce) show(if (make) "Added ${ref.fn.name} to Favourites" else "Removed ${ref.fn.name} from Favourites")
        scope.launch {
            try {
                client.send(
                    "/api/favourites",
                    body = JSONObject().put("deviceId", fav.deviceId).put("code", fav.code).put("favourite", make),
                )
            } catch (e: Exception) {
                apply(!make)
                handle(e)
            }
        }
    }

    fun unlockApp() {
        scope.launch {
            try {
                client.send("/api/lock", "PUT", JSONObject().put("locked", false))
                _state.update { it.copy(appLocked = false, lockReason = null) }
                reloadQuietly()
            } catch (e: Exception) {
                handle(e)
            }
        }
    }

    // endregion

    // region Feedback

    fun show(text: String, error: Boolean = false) {
        val toast = Toast(toastIds.incrementAndGet(), text, error)
        _state.update { it.copy(toast = toast) }
        scope.launch {
            delay(3_500)
            if (current.toast?.id == toast.id) _state.update { it.copy(toast = null) }
        }
    }

    fun dismissToast() = _state.update { it.copy(toast = null) }

    // region Goodnight round

    /** Asks the device itself (?fresh=1), not a cache; false when the panel didn't answer. */
    suspend fun fetchFresh(deviceId: String): Boolean = main {
        try {
            val map = Parse.status(client.get("/api/devices/$deviceId/status?fresh=1", timeoutSec = 20))
            _state.update { s -> s.copy(values = s.values + (deviceId to map), offline = s.offline - deviceId) }
            true
        } catch (e: Exception) {
            if (e is HubException.Unauthorized) expireSession()
            false
        }
    }

    suspend fun goodnightConfig(): Goodnight.Config? = main { runCatching { Goodnight.parse(client.get("/api/goodnight")) }.getOrNull() }

    suspend fun goodnightFinished(on: List<String>) {
        main { runCatching { client.send("/api/goodnight/check", body = JSONObject().put("on", JSONArray(on))) } }
    }

    // endregion

    // region Edit Mode (admin writes; the hub enforces the admin role on every one)

    fun setEditMode(on: Boolean) {
        prefs.put(EDIT_MODE, if (on) "1" else null)
        _state.update { it.copy(editMode = on) }
    }

    /** A write: null on success (the house reloads), else the hub's message. */
    suspend fun write(path: String, method: String = "POST", body: JSONObject? = null, timeoutSec: Long = 25): String? = main {
        try {
            client.send(path, method, body, timeoutSec)
            runCatching { loadAll() }
            null
        } catch (e: Exception) {
            when (e) {
                is HubException.Unauthorized -> expireSession()
                is HubException.Unreachable -> reconnect()
            }
            e.message ?: "Something went wrong."
        }
    }

    suspend fun renameRoom(id: String, name: String) = write("/api/rooms/$id", "PATCH", JSONObject().put("name", name.trim()))
    suspend fun addRoom(name: String) = write("/api/rooms", body = JSONObject().put("name", name.trim()))
    suspend fun setRoomLock(id: String, password: String) = write("/api/rooms/$id/lock", "PUT", JSONObject().put("password", password))
    suspend fun removeRoomLock(id: String) = write("/api/rooms/$id/lock", "DELETE")
    suspend fun cloudSync() = write("/api/sync", timeoutSec = 120)

    /** Only changed control labels are sent (defaults aren't pinned as overrides); protect is PUT per changed control. */
    suspend fun saveDevice(device: UiDevice, name: String, roomId: String, labels: Map<String, String>, protected: Map<String, Boolean>): String? {
        val changed = JSONObject()
        for (f in device.functions) labels[f.code]?.let { if (it != f.name) changed.put(f.code, it) }
        val err = write("/api/devices/${device.id}", "PATCH", JSONObject().put("name", name.trim()).put("roomId", roomId).put("controls", changed))
        if (err != null) return err
        for (f in device.functions) {
            val p = protected[f.code] ?: continue
            if (p != f.protected) write("/api/devices/${device.id}/protect", "PUT", JSONObject().put("code", f.code).put("protected", p))?.let { return it }
        }
        return null
    }

    // endregion

    // region Schedules and wattage

    /** Re-reads the pending schedules; a failure keeps the last list. */
    suspend fun loadSchedules() = main {
        runCatching { Schedules.parse(client.get("/api/schedules")) }.onSuccess { list -> _state.update { it.copy(schedules = list) } }
            .onFailure { if (it is HubException.Unauthorized) expireSession() }
        Unit
    }

    /** null on success, else the hub's message (423 when the room is locked). */
    suspend fun createSchedule(deviceId: String, code: String, value: JsonValue, delayMin: Int): String? = scheduleWrite {
        client.send("/api/schedules", body = Schedules.body(deviceId, code, value, delayMin))
    }

    suspend fun cancelSchedule(id: String): String? = scheduleWrite { client.send("/api/schedules/$id", "DELETE") }

    private suspend fun scheduleWrite(work: suspend () -> Unit): String? = main {
        val err = try {
            work()
            null
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            if (e is HubException.Unauthorized) expireSession()
            e.message ?: "Something went wrong"
        }
        loadSchedules()
        err
    }

    /** What each control draws; null when the hub can't say (older hubs). */
    suspend fun wattage(): Map<String, WattEstimate>? = main {
        runCatching { Wattage.parseEstimates(client.get("/api/wattage")) }.getOrNull()
    }

    // endregion

    private fun handle(e: Throwable) {
        when (e) {
            is kotlinx.coroutines.CancellationException -> return
            is HubException.Unauthorized -> return expireSession()
            is HubException.Unreachable -> {
                // One failed request is not a lost hub: the check probes before giving up on it.
                show("That didn't reach the hub. Try again.", error = true)
                reconnect()
            }
            else -> show(e.message ?: "Something went wrong.", error = true)
        }
    }

    // endregion

    /** Waits (briefly) for the first live snapshot, for surfaces that just opened. */
    suspend fun awaitLive(timeoutMs: Long) {
        withTimeoutOrNull(timeoutMs) {
            while (!current.live && current.phase == Phase.READY && !noLiveStream) delay(100)
        }
    }

    private companion object {
        const val EDIT_MODE = "sleek-edit-mode"
        const val ASK_AGAIN_MS = 30 * 60_000L
        const val POWER_WATCH = "power_watch"
    }
}

private fun Map<String, Map<String, JsonValue>>.with(deviceId: String, code: String, v: JsonValue) =
    this + (deviceId to ((this[deviceId] ?: emptyMap()) + (code to v)))
