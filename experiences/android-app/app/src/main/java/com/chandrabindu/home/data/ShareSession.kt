package com.chandrabindu.home.data

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import androidx.core.content.ContextCompat
import com.chandrabindu.home.ShareService
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.sse.EventSource
import org.json.JSONObject
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.coroutineContext
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

enum class SharePhase { IDLE, STARTING, READY, WAITING, CONNECTED }
enum class ShareError { OFF_LAN, BUSY, NETWORK }
enum class ShareFileStatus { WAITING, ACTIVE, DONE, CANCELLED, FAILED }

data class SharePeer(val peerId: String, val name: String, val device: String, val guest: Boolean)

data class ShareFile(val id: String, val name: String, val size: Long, val outgoing: Boolean, val status: ShareFileStatus, val done: Long, val speed: Long)

data class ShareUiState(
    val phase: SharePhase = SharePhase.IDLE,
    val role: String? = null,
    val selfName: String? = null,
    val partner: SharePeer? = null,
    val peers: List<SharePeer> = emptyList(),
    val requests: List<SharePeer> = emptyList(),
    val relay: Boolean = false,
    val notice: String? = null,
    val error: ShareError? = null,
    val files: List<ShareFile> = emptyList(),
) {
    val inFlight get() = if (phase == SharePhase.CONNECTED) files.count { it.status == ShareFileStatus.WAITING || it.status == ShareFileStatus.ACTIVE } else 0
}

/** One file going either way. Receive-side bytes arrive on WebRTC's thread, under this object's lock. */
private class Tx(val id: String, val name: String, val size: Long, override val outgoing: Boolean, val mime: String, val uri: Uri? = null) : RelayRow {
    @Volatile var status = ShareFileStatus.WAITING
    @Volatile var done = 0L
    @Volatile var stopped = false
    val speed = Speed { SystemClock.elapsedRealtime() }
    var offered = false
    var dc: DataChannel? = null
    var job: Job? = null
    val low = Channel<Unit>(Channel.CONFLATED)
    // Receiving
    var incoming: Incoming? = null
    var out: FileOutputStream? = null
    var part: File? = null
    var doneSeen = false
    @Volatile var dcClosed = false
    var saving = false
    override var relayStarted = false
    override val active get() = status == ShareFileStatus.ACTIVE
}

/**
 * Nearby Share: hub signalling, the WebRTC connection, the transfer engine and saving to Downloads
 * (components/share/shareClient.ts). Bookkeeping runs on one [serial] thread; file I/O and sending
 * run on IO jobs.
 */
class ShareSession(private val context: Context, private val api: ShareApi, private val scope: CoroutineScope) {
    private val _state = MutableStateFlow(ShareUiState())
    val state: StateFlow<ShareUiState> = _state.asStateFlow()
    private val s get() = _state.value

    private val serial = Dispatchers.IO.limitedParallelism(1)
    private val factory by lazy {
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions())
        PeerConnectionFactory.builder().createPeerConnectionFactory()
    }
    private val partDir get() = File(context.cacheDir, "share")

    private var es: EventSource? = null
    private var pc: PeerConnection? = null
    private var ctl: DataChannel? = null
    private var ctlOpened = false
    private val pendingIce = mutableListOf<IceCandidate>()
    private val txs = ConcurrentHashMap<String, Tx>()
    private val order = mutableListOf<String>()
    private val saved = mutableSetOf<String>()
    private var timer: Job? = null
    private var tick: Job? = null
    private var serviceOn = false
    // The screen is gone with files still going: leave once they finish.
    private var away = false
    // Relay-mode signals reach the hub in the order sent: `relay` before any queued `ctl offer`.
    private var relaySignals = Serial()
    // Bumped on every start and leave, so a late answer from an earlier session changes nothing.
    private var gen = 0

    private fun post(block: suspend () -> Unit) = scope.launch(serial) { block() }

    private fun set(f: (ShareUiState) -> ShareUiState) = _state.update(f)

    private fun emitFiles() {
        val files = order.mapNotNull { txs[it] }.map { t ->
            ShareFile(t.id, t.name, t.size, t.outgoing, t.status, t.done, if (t.status == ShareFileStatus.ACTIVE) t.speed.perSecond() else 0)
        }
        set { it.copy(files = files) }
        if (away && s.inFlight == 0 && s.phase != SharePhase.IDLE) post { if (away && s.inFlight == 0) leaveNow() }
    }

    /**
     * The foreground service keeps the process alive while connected (it stops itself when the pairing
     * ends). Android 12+ refuses a start from the background: retried on the next file or when the app
     * comes back to the front.
     */
    private fun ensureService() {
        if (serviceOn || s.phase != SharePhase.CONNECTED) return
        serviceOn = runCatching { ContextCompat.startForegroundService(context, Intent(context, ShareService::class.java)) }.isSuccess
    }

    /** The app came to the front. */
    fun onForeground() = post { ensureService() }

    /** The service could not go to the foreground and stopped. */
    fun serviceStopped() = post { serviceOn = false }

    /** The Nearby Share screen opened or closed (not a rotation). Closing leaves now, or once files finish. */
    fun screen(open: Boolean) = post {
        away = !open
        if (!open && s.inFlight == 0) leaveNow()
    }

    // region Lifecycle

    fun start(role: String) = post {
        if (s.phase != SharePhase.IDLE) leaveNow()
        val g = ++gen
        partDir.deleteRecursively() // pieces left by a killed process
        set { ShareUiState(phase = SharePhase.STARTING, role = role) }
        val device = if (context.resources.configuration.smallestScreenWidthDp >= 600) "tablet" else "phone"
        val hello = try {
            api.hello(role, device)
        } catch (e: ShareException) {
            if (g == gen) set { ShareUiState(error = errorOf(e)) }
            return@post
        }
        if (g != gen) return@post
        set { it.copy(phase = SharePhase.READY, selfName = hello.name) }
        val source = try { api.events(listener(g)) } catch (e: ShareException) { return@post fail(errorOf(e)) }
        if (g != gen) return@post source.cancel()
        es = source
        tick = scope.launch(serial) {
            while (true) {
                delay(500)
                if (txs.values.any { it.status == ShareFileStatus.ACTIVE }) emitFiles()
            }
        }
    }

    private fun errorOf(e: ShareException) = when {
        e.lanOnly -> ShareError.OFF_LAN
        e.status == 429 -> ShareError.BUSY
        else -> ShareError.NETWORK
    }

    private fun listener(g: Int) = object : ShareApi.Events {
        override fun onEvent(type: String, data: JSONObject) {
            post {
                if (g != gen) return@post
                when (type) {
                    "peers" -> {
                        val a = data.optJSONArray("peers")
                        val peers = (0 until (a?.length() ?: 0)).map { a!!.getJSONObject(it) }.map { peer(it.optString("peerId"), it) }
                        set { it.copy(peers = peers) }
                    }
                    "signal" -> onSignal(data.optString("from"), data.optString("type"), data.optJSONObject("data") ?: JSONObject())
                    "gone" -> onGone(data.optString("peerId"))
                }
            }
        }

        override fun onFailure(e: ShareException) {
            post { if (g == gen && es != null) fail(errorOf(e)) }
        }
    }

    private fun peer(id: String, o: JSONObject) = SharePeer(id, o.optString("name"), o.optString("device", "computer"), o.optBoolean("guest"))

    /** The hub or the network went away: unfinished files fail. */
    private suspend fun fail(error: ShareError) {
        gen++
        markUnfinished(ShareFileStatus.FAILED)
        teardownPair()
        stopStream()
        set { it.copy(phase = SharePhase.IDLE, role = null, selfName = null, partner = null, peers = emptyList(), requests = emptyList(), relay = false, error = error) }
    }

    private fun stopStream() {
        val e = es
        es = null
        e?.cancel()
        tick?.cancel()
        tick = null
    }

    /** Leave Nearby Share altogether (screen closed, sign-out). */
    fun leave() = post { leaveNow() }

    private suspend fun leaveNow() {
        gen++
        away = false
        // Captured now: a start() right after replaces them.
        val id = api.peerId
        val token = api.peerToken
        if (es != null) scope.launch(Dispatchers.IO) { api.bye(id, token) }
        teardownPair()
        stopStream()
        resetFiles()
        set { ShareUiState() }
    }

    /** End the connection (or a pending request) but stay visible. */
    fun close() = post {
        val p = s.partner ?: return@post
        val connected = s.phase == SharePhase.CONNECTED
        closeSequence(
            sendClose = { if (connected) sendCtl(Ctl.Close) },
            bye = { api.signal(p.peerId, "bye") },
            // endPair disposes the channel and the peer connection; skipped if the pairing already ended.
            closePc = { if (s.partner === p) endPair(null) },
        )
    }

    private suspend fun endPair(notice: String?) {
        teardownPair()
        set { it.copy(phase = SharePhase.READY, partner = null, requests = emptyList(), relay = false, notice = notice) }
    }

    private fun markUnfinished(status: ShareFileStatus) {
        for (t in txs.values) if (!t.saving && (t.status == ShareFileStatus.ACTIVE || t.status == ShareFileStatus.WAITING)) t.status = status
    }

    /** Stops every file (unfinished ones become Cancelled unless already marked), drops part files and the connection. */
    private suspend fun teardownPair() {
        timer?.cancel()
        timer = null
        markUnfinished(ShareFileStatus.CANCELLED)
        for (t in txs.values) stopTx(t)
        relaySignals = Serial()
        serviceOn = false // the service sees the pairing end and stops itself
        emitFiles()
        val c = ctl
        ctl = null
        ctlOpened = false
        c?.let { dispose(it) }
        pc?.dispose()
        pc = null
        pendingIce.clear()
    }

    /** Ends a file's work: its job, its channel and (unless it is being saved) its part file. */
    private suspend fun stopTx(t: Tx) {
        t.stopped = true
        t.low.trySend(Unit)
        t.job?.cancelAndJoin()
        t.job = null
        t.dc?.let { dispose(it) }
        t.dc = null
        t.uri?.let { u -> runCatching { context.contentResolver.releasePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION) } }
        if (!t.saving) closePart(t, delete = true)
    }

    private fun closePart(t: Tx, delete: Boolean) {
        synchronized(t) {
            runCatching { t.out?.close() }
            t.out = null
        }
        if (delete) t.part?.delete()
    }

    private fun dispose(dc: DataChannel) {
        runCatching {
            dc.unregisterObserver()
            dc.close()
            dc.dispose()
        }
    }

    private fun resetFiles() {
        txs.clear()
        order.clear()
        saved.clear()
        emitFiles()
    }

    // endregion

    // region Hub events

    private suspend fun onGone(id: String) {
        val partner = s.partner
        if (partner?.peerId == id) partnerLost(partner.name)
        else set { st -> st.copy(requests = st.requests.filter { it.peerId != id }) }
    }

    private suspend fun partnerLost(name: String) {
        markUnfinished(ShareFileStatus.FAILED)
        endPair("$name left")
    }

    private suspend fun onSignal(from: String, type: String, data: JSONObject) {
        val partner = s.partner
        when {
            type == "request" && s.role == "receive" -> {
                if (s.requests.none { it.peerId == from }) set { it.copy(requests = it.requests + peer(from, data)) }
            }
            type == "bye" -> {
                if (partner?.peerId == from) endPair("${partner.name} closed the connection")
                else set { st -> st.copy(requests = st.requests.filter { it.peerId != from }) }
            }
            partner?.peerId != from -> {}
            type == "decline" -> {
                val reason = data.optString("reason").takeIf { it == "busy" || it == "timeout" } ?: "declined"
                endPair(pendingCopy(partner.name, reason))
            }
            type == "accept" && s.role == "send" && s.phase == SharePhase.WAITING -> {
                set { it.copy(phase = SharePhase.CONNECTED, notice = null) }
                ensureService()
                runCatching { openAsSender(from) }.onFailure { if (it is CancellationException) throw it; goRelay(true) }
            }
            type == "offer" -> runCatching { openAsReceiver(from, data.optString("sdp")) }
            type == "answer" -> runCatching {
                pc?.setDescription(local = false, SessionDescription(SessionDescription.Type.ANSWER, data.optString("sdp")))
                flushIce()
            }
            type == "ice" -> {
                val sdp = data.optString("candidate")
                if (sdp.isEmpty()) return
                val c = IceCandidate(if (data.isNull("sdpMid")) "" else data.optString("sdpMid"), data.optInt("sdpMLineIndex"), sdp)
                val p = pc
                if (p != null && p.remoteDescription != null) p.addIceCandidate(c) else pendingIce += c
            }
            type == "relay" -> goRelay(false)
            type == "ctl" -> parseCtl(data.toString())?.let { onCtl(it) }
        }
    }

    private fun flushIce() {
        val p = pc ?: return
        pendingIce.forEach { p.addIceCandidate(it) }
        pendingIce.clear()
    }

    // endregion

    // region User actions

    fun request(peerId: String) = post {
        val peer = s.peers.firstOrNull { it.peerId == peerId } ?: return@post
        if (s.phase != SharePhase.READY) return@post
        resetFiles()
        set { it.copy(phase = SharePhase.WAITING, partner = peer, notice = null) }
        when (api.signal(peerId, "request")) {
            200 -> {}
            409 -> endPair(pendingCopy(peer.name, "busy"))
            404 -> endPair("${peer.name} left")
            else -> endPair(pendingCopy(peer.name, "declined"))
        }
    }

    fun answer(from: String, accept: Boolean) = post {
        val r = s.requests.firstOrNull { it.peerId == from } ?: return@post
        if (!accept) {
            set { st -> st.copy(requests = st.requests.filter { it.peerId != from }) }
            api.signal(from, "decline", JSONObject().put("reason", "declined"))
            return@post
        }
        // Pair first: the sender's offer can arrive before this POST returns.
        resetFiles()
        set { it.copy(phase = SharePhase.CONNECTED, partner = r, requests = emptyList(), notice = null) }
        ensureService()
        if (api.signal(from, "accept") != 200) endPair(null)
    }

    fun addFiles(uris: List<Uri>) = post {
        if (s.phase != SharePhase.CONNECTED || s.role != "send") return@post
        val resolver = context.contentResolver
        for (uri in uris) {
            val info = runCatching {
                resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                    if (c.moveToFirst() && !c.isNull(1)) c.getString(0).orEmpty() to c.getLong(1) else null
                }
            }.getOrNull()?.takeIf { it.first.isNotBlank() && it.second >= 0 }
            val id = newFileId()
            if (info == null) {
                txs[id] = Tx(id, "File", 0, true, "").also { it.status = ShareFileStatus.FAILED }
            } else {
                // The picker's grant ends with the screen, and the file may only be read later.
                runCatching { resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                txs[id] = Tx(id, info.first, info.second, true, resolver.getType(uri) ?: "application/octet-stream", uri)
            }
            order += id
        }
        emitFiles()
        pump()
    }

    fun cancel(id: String) = post {
        val t = txs[id] ?: return@post
        if (t.status != ShareFileStatus.WAITING && t.status != ShareFileStatus.ACTIVE) return@post
        t.status = ShareFileStatus.CANCELLED
        stopTx(t)
        if (t.offered || !t.outgoing) sendCtl(Ctl.Cancel(id))
        emitFiles()
        pump()
    }

    // endregion

    // region Connection

    private fun newPc(to: String): PeerConnection {
        val config = PeerConnection.RTCConfiguration(emptyList()).apply { sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN }
        var mine: PeerConnection? = null // this callback's own pc, so an old link's FAILED can't end a newer pairing
        val conn = factory.createPeerConnection(config, object : PeerConnection.Observer {
            override fun onIceCandidate(c: IceCandidate) {
                val data = JSONObject().put("candidate", c.sdp).put("sdpMid", c.sdpMid).put("sdpMLineIndex", c.sdpMLineIndex)
                scope.launch(Dispatchers.IO) { api.signal(to, "ice", data) }
            }

            override fun onDataChannel(dc: DataChannel) {
                if (dc.label() == "ctl") {
                    post {
                        ctl = dc
                        if (dc.state() == DataChannel.State.OPEN) ctlOpened = true
                    }
                    return bindCtl(dc)
                }
                val t = txs[dc.label().removePrefix("f:")]
                if (t == null || t.outgoing) post { dispose(dc) } else bindData(t, dc)
            }

            override fun onConnectionChange(newState: PeerConnection.PeerConnectionState) {
                // The link died after it worked (Wi-Fi off, out of range): sooner than waiting for the hub's expiry.
                if (newState == PeerConnection.PeerConnectionState.FAILED) post {
                    if (pc === mine && ctlOpened && s.phase == SharePhase.CONNECTED && !s.relay) lostAfterGrace { pc === mine && !s.relay }
                }
            }

            override fun onSignalingChange(p0: PeerConnection.SignalingState) {}
            override fun onIceConnectionChange(p0: PeerConnection.IceConnectionState) {}
            override fun onIceConnectionReceivingChange(p0: Boolean) {}
            override fun onIceGatheringChange(p0: PeerConnection.IceGatheringState) {}
            override fun onIceCandidatesRemoved(p0: Array<out IceCandidate>) {}
            override fun onAddStream(p0: MediaStream) {}
            override fun onRemoveStream(p0: MediaStream) {}
            override fun onRenegotiationNeeded() {}
        }) ?: throw IOException("no peer connection")
        mine = conn
        pc = conn
        return conn
    }

    private fun bindCtl(ch: DataChannel) {
        ch.registerObserver(object : DataChannel.Observer {
            override fun onBufferedAmountChange(previous: Long) {}

            override fun onStateChange() {
                val st = ch.state()
                post {
                    if (ctl !== ch) return@post
                    if (st == DataChannel.State.OPEN) {
                        ctlOpened = true
                        timer?.cancel()
                        timer = null
                        pump()
                    } else if (st == DataChannel.State.CLOSED && s.phase == SharePhase.CONNECTED) {
                        // Closed under us (not by close() or the relay switch): the partner is gone,
                        // unless their close / bye is still on its way.
                        lostAfterGrace { ctl === ch }
                    }
                }
            }

            override fun onMessage(b: DataChannel.Buffer) {
                if (b.binary) return
                val bytes = ByteArray(b.data.remaining()).also { b.data.get(it) }
                post { parseCtl(String(bytes))?.let { onCtl(it) } }
            }
        })
    }

    /** "<name> left" after [CLOSE_GRACE_MS], if no close or bye came meanwhile and the pairing is unchanged. */
    private fun lostAfterGrace(still: () -> Boolean) {
        val p = s.partner ?: return
        val g = gen
        scope.launch(serial) {
            delay(CLOSE_GRACE_MS)
            if (g == gen && s.partner === p && s.phase == SharePhase.CONNECTED && still()) partnerLost(p.name)
        }
    }

    private suspend fun openAsSender(to: String) {
        val conn = newPc(to)
        val ch = conn.createDataChannel("ctl", DataChannel.Init().apply { ordered = true })
        ctl = ch
        bindCtl(ch)
        timer = scope.launch(serial) {
            delay(CONNECT_TIMEOUT_MS)
            if (ctl?.state() != DataChannel.State.OPEN) goRelay(true)
        }
        val offer = conn.createDescription(offer = true)
        conn.setDescription(local = true, offer)
        api.signal(to, "offer", JSONObject().put("sdp", offer.description))
    }

    private suspend fun openAsReceiver(from: String, sdp: String) {
        val conn = newPc(from)
        conn.setDescription(local = false, SessionDescription(SessionDescription.Type.OFFER, sdp))
        flushIce()
        val answer = conn.createDescription(offer = false)
        conn.setDescription(local = true, answer)
        api.signal(from, "answer", JSONObject().put("sdp", answer.description))
    }

    private suspend fun goRelay(initiator: Boolean) {
        if (s.relay || s.phase != SharePhase.CONNECTED) return
        timer?.cancel()
        timer = null
        ctl?.let { dispose(it) }
        ctl = null
        pc?.dispose()
        pc = null
        set { it.copy(relay = true) }
        val to = s.partner?.peerId ?: return
        // Taken before any other relay signal: queued offers line up behind it, so the receiver switches first.
        if (initiator) relaySignals { api.signal(to, "relay") }
        else for (t in relayResumes(order.mapNotNull { txs[it] }.filter { !it.saving })) acceptFile(t)
        pump()
    }

    private fun ready() = s.phase == SharePhase.CONNECTED && (s.relay || ctl?.state() == DataChannel.State.OPEN)

    private suspend fun sendCtl(m: Ctl) {
        if (s.relay) {
            s.partner?.let { p -> relaySignals { api.signal(p.peerId, "ctl", ctlJson(m)) } }
        } else {
            runCatching { ctl?.send(DataChannel.Buffer(ByteBuffer.wrap(encodeCtl(m).toByteArray()), false)) }
        }
    }

    // endregion

    // region Control messages

    private suspend fun onCtl(m: Ctl) {
        when (m) {
            Ctl.Close -> endPair("${s.partner?.name.orEmpty()} closed the connection")
            is Ctl.Offer -> onOffer(m)
            is Ctl.Accept -> txs[m.id]?.takeIf { it.outgoing }?.let { startSending(it) }
            is Ctl.Received -> txs[m.id]?.takeIf { it.outgoing }?.let { finishRow(it, ShareFileStatus.DONE) }
            is Ctl.Cancel -> txs[m.id]?.let { t ->
                if (t.status == ShareFileStatus.WAITING || t.status == ShareFileStatus.ACTIVE) t.status = ShareFileStatus.CANCELLED
                stopTx(t)
                emitFiles()
                pump()
            }
            is Ctl.Done -> txs[m.id]?.takeIf { !it.outgoing }?.let { it.doneSeen = true; tryFinish(it) }
        }
    }

    private suspend fun finishRow(t: Tx, status: ShareFileStatus) {
        if (t.status == ShareFileStatus.DONE || t.status == ShareFileStatus.CANCELLED) return
        t.status = status
        if (status == ShareFileStatus.DONE) t.done = t.size
        stopTx(t)
        emitFiles()
        pump()
    }

    // endregion

    // region Sending

    private suspend fun pump() {
        if (s.role != "send" || !ready()) return
        var inFlight = txs.values.count { it.outgoing && it.offered && (it.status == ShareFileStatus.WAITING || it.status == ShareFileStatus.ACTIVE) }
        for (id in order) {
            if (inFlight >= MAX_IN_FLIGHT) break
            val t = txs[id] ?: continue
            if (!t.outgoing || t.offered || t.status != ShareFileStatus.WAITING) continue
            t.offered = true
            inFlight++
            sendCtl(Ctl.Offer(t.id, t.name.take(255), t.size, t.mime))
        }
    }

    private fun startSending(t: Tx) {
        if (t.status != ShareFileStatus.WAITING) return
        t.status = ShareFileStatus.ACTIVE
        ensureService()
        emitFiles()
        val relay = s.relay
        val to = s.partner?.peerId ?: return
        val conn = pc
        t.job = scope.launch(Dispatchers.IO) {
            try {
                if (relay) sendRelay(t, to) else sendDirect(t, conn ?: throw IOException("no connection"))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                withContext(serial) {
                    if (!t.stopped && t.status == ShareFileStatus.ACTIVE) {
                        t.status = ShareFileStatus.FAILED
                        sendCtl(Ctl.Cancel(t.id))
                        t.job = null
                        stopTx(t)
                        emitFiles()
                        pump()
                    }
                }
            }
        }
    }

    private fun open(t: Tx): InputStream = context.contentResolver.openInputStream(t.uri ?: throw IOException()) ?: throw IOException()

    private suspend fun sendDirect(t: Tx, conn: PeerConnection) {
        val dc = withContext(serial) { conn.createDataChannel("f:${t.id}", DataChannel.Init().apply { ordered = true }) } ?: throw IOException()
        withContext(serial) { if (t.stopped) dispose(dc) else t.dc = dc }
        if (t.stopped) return
        val opened = CompletableDeferred<Unit>()
        dc.registerObserver(object : DataChannel.Observer {
            // Android's channel has no low-water event of its own: wake the sender once the buffer drains.
            override fun onBufferedAmountChange(previous: Long) {
                if (runCatching { dc.bufferedAmount() }.getOrDefault(0) <= LOW_WATER) t.low.trySend(Unit)
            }

            override fun onStateChange() {
                when (runCatching { dc.state() }.getOrNull()) {
                    DataChannel.State.OPEN -> opened.complete(Unit)
                    DataChannel.State.CLOSED, null -> { opened.completeExceptionally(IOException("closed")); t.low.trySend(Unit) }
                    else -> {}
                }
            }

            override fun onMessage(b: DataChannel.Buffer) {}
        })
        if (dc.state() == DataChannel.State.OPEN) opened.complete(Unit)
        opened.await()
        val buf = ByteArray(CHUNK)
        var sent = 0L
        open(t).use { input ->
            while (true) {
                coroutineContext.ensureActive()
                val n = input.readFull(buf)
                if (n <= 0) break
                // Paused above HIGH_WATER, resumes at LOW_WATER (also when only the 500 ms recheck wakes it).
                if (shouldPause(dc.bufferedAmount())) while (dc.bufferedAmount() > LOW_WATER) {
                    withTimeoutOrNull(500) { t.low.receive() }
                    coroutineContext.ensureActive()
                    if (dc.state() != DataChannel.State.OPEN) throw IOException("closed")
                }
                if (dc.state() != DataChannel.State.OPEN || !dc.send(DataChannel.Buffer(ByteBuffer.wrap(buf, 0, n), true))) throw IOException("closed")
                sent += n
                t.speed.add(n.toLong())
                t.done = maxOf(0, sent - dc.bufferedAmount())
            }
        }
        withContext(serial) {
            if (t.stopped) return@withContext
            sendCtl(Ctl.Done(t.id))
            runCatching { dc.close() } // queued bytes still go out before the channel shuts
        }
    }

    private suspend fun sendRelay(t: Tx, to: String) {
        val buf = ByteArray(RELAY_PIECE)
        var seq = 0
        open(t).use { input ->
            while (true) {
                val n = input.readFull(buf)
                if (n <= 0) break
                while (true) {
                    coroutineContext.ensureActive()
                    val (code, o) = api.relayPut(to, t.id, seq, buf, n)
                    if (code == 200) break
                    // 409 with the next seq: the piece landed but the answer was lost.
                    if (code == 409 && o.optInt("expected", -1) == seq + 1) break
                    if (code in listOf(400, 403, 409, 410, 413)) throw IOException("relay $code")
                    delay(if (code == 429 || code == 503) 1000 else 500)
                }
                seq++
                t.speed.add(n.toLong())
                t.done += n
            }
        }
        withContext(serial) { if (!t.stopped) sendCtl(Ctl.Done(t.id)) }
    }

    // endregion

    // region Receiving

    private suspend fun onOffer(m: Ctl.Offer) {
        if (s.role != "receive" || txs.containsKey(m.id)) return
        val name = cleanFileName(m.name, saved)
        saved += name
        val t = Tx(m.id, name, m.size, false, m.mime)
        try {
            partDir.mkdirs()
            val part = File(partDir, "${m.id}.part")
            t.part = part
            t.out = FileOutputStream(part)
        } catch (e: IOException) {
            t.status = ShareFileStatus.FAILED
        }
        txs[m.id] = t
        order += m.id
        if (t.status == ShareFileStatus.FAILED) {
            sendCtl(Ctl.Cancel(m.id))
            emitFiles()
        } else {
            ensureService()
            acceptFile(t)
        }
    }

    /** Ready for bytes: also re-run for files accepted just before the switch to relay (that accept may be lost). */
    private suspend fun acceptFile(t: Tx) {
        t.status = ShareFileStatus.ACTIVE
        synchronized(t) {
            runCatching { t.out?.channel?.truncate(0) }
            t.done = 0
            t.incoming = Incoming(t.size)
        }
        if (s.relay) receiveRelay(t)
        emitFiles()
        sendCtl(Ctl.Accept(t.id))
    }

    /** Writes bytes straight to the part file. False when the file has to stop (too many bytes, disk error). */
    private fun write(t: Tx, data: ByteBuffer): Boolean {
        synchronized(t) {
            val out = t.out ?: return false
            if (t.status != ShareFileStatus.ACTIVE) return false
            val n = data.remaining()
            if (!t.incoming!!.add(n)) {
                post { failRecv(t) }
                return false
            }
            try {
                while (data.hasRemaining()) out.channel.write(data)
            } catch (e: IOException) {
                post { failRecv(t) }
                return false
            }
            t.done += n
            t.speed.add(n.toLong())
            if (t.incoming!!.complete()) post { tryFinish(t) }
            return true
        }
    }

    private fun bindData(t: Tx, ch: DataChannel) {
        post { if (t.stopped) dispose(ch) else t.dc = ch }
        ch.registerObserver(object : DataChannel.Observer {
            override fun onBufferedAmountChange(previous: Long) {}

            override fun onStateChange() {
                if (runCatching { ch.state() }.getOrNull() == DataChannel.State.CLOSED) post {
                    t.dcClosed = true
                    tryFinish(t)
                }
            }

            override fun onMessage(b: DataChannel.Buffer) {
                if (b.binary) write(t, b.data)
            }
        })
    }

    private fun receiveRelay(t: Tx) {
        val from = s.partner?.peerId ?: return
        t.relayStarted = true
        t.job = scope.launch(Dispatchers.IO) {
            try {
                var seq = 0
                while (!t.stopped && t.status == ShareFileStatus.ACTIVE && t.incoming?.complete() == false) {
                    val (code, bytes) = api.relayGet(from, t.id, seq)
                    when {
                        code == 0 -> delay(500)
                        code == 429 -> delay(1000)
                        code == 204 -> {}
                        code != 200 || bytes == null -> throw IOException("relay $code")
                        !write(t, ByteBuffer.wrap(bytes)) -> return@launch
                        else -> seq++
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                withContext(serial) { t.job = null; failRecv(t) }
            }
        }
    }

    private suspend fun tryFinish(t: Tx) {
        if (t.status != ShareFileStatus.ACTIVE || t.saving) return
        val full = t.incoming?.complete() == true
        // Bytes and `done` travel on different channels: wait for both before deciding.
        if (full && (t.doneSeen || s.relay)) return save(t)
        if (t.doneSeen && t.dcClosed && !full) failRecv(t)
    }

    private suspend fun failRecv(t: Tx) {
        if (t.status != ShareFileStatus.ACTIVE || t.saving) return
        t.status = ShareFileStatus.FAILED // a partial file is never saved
        stopTx(t)
        sendCtl(Ctl.Cancel(t.id))
        emitFiles()
    }

    private fun save(t: Tx) {
        t.saving = true
        closePart(t, delete = false)
        scope.launch(Dispatchers.IO) {
            val part = t.part
            val ok = part != null && runCatching { saveToDownloads(part, t.name) }.isSuccess
            part?.delete()
            withContext(serial) {
                t.saving = false
                if (t.status != ShareFileStatus.ACTIVE) return@withContext
                if (ok) {
                    sendCtl(Ctl.Received(t.id))
                    finishRow(t, ShareFileStatus.DONE)
                } else {
                    failRecv(t)
                }
            }
        }
    }

    private fun saveToDownloads(part: File, name: String) {
        // The type follows the name; the sender's claimed type could make Android rename the file.
        val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
        if (Build.VERSION.SDK_INT >= 29) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IOException("no entry")
            try {
                (resolver.openOutputStream(uri) ?: throw IOException()).use { o -> part.inputStream().use { it.copyTo(o, CHUNK) } }
                resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) {
                resolver.delete(uri, null, null)
                throw e
            }
        } else {
            // Android 8 and 9: the app's own Downloads folder, as Drive downloads do.
            val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: throw IOException("no storage")
            dir.mkdirs()
            part.copyTo(File(dir, cleanFileName(name, dir.list()?.toSet().orEmpty())))
        }
    }

    // endregion
}

/** Fills [buf] unless the stream ends first; the count read (0 at the end). */
private fun InputStream.readFull(buf: ByteArray): Int {
    var n = 0
    while (n < buf.size) {
        val r = read(buf, n, buf.size - n)
        if (r < 0) break
        n += r
    }
    return n
}

private suspend fun PeerConnection.createDescription(offer: Boolean): SessionDescription = suspendCancellableCoroutine { c ->
    val o = object : SdpObserver {
        override fun onCreateSuccess(d: SessionDescription) { if (c.isActive) c.resume(d) }
        override fun onCreateFailure(e: String?) { if (c.isActive) c.resumeWithException(IOException(e)) }
        override fun onSetSuccess() {}
        override fun onSetFailure(e: String?) {}
    }
    if (offer) createOffer(o, MediaConstraints()) else createAnswer(o, MediaConstraints())
}

private suspend fun PeerConnection.setDescription(local: Boolean, d: SessionDescription): Unit = suspendCancellableCoroutine { c ->
    val o = object : SdpObserver {
        override fun onCreateSuccess(d: SessionDescription) {}
        override fun onCreateFailure(e: String?) {}
        override fun onSetSuccess() { if (c.isActive) c.resume(Unit) }
        override fun onSetFailure(e: String?) { if (c.isActive) c.resumeWithException(IOException(e)) }
    }
    if (local) setLocalDescription(o, d) else setRemoteDescription(o, d)
}
