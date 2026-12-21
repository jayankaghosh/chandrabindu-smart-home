package com.chandrabindu.home.data

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.security.SecureRandom

// Nearby Share peer protocol, the same on every client (components/share/shareProtocol.ts). No Android here.

const val CHUNK = 65536
const val HIGH_WATER = 4194304L
const val LOW_WATER = 1048576L
const val MAX_IN_FLIGHT = 3
const val RELAY_PIECE = 1048576
const val CONNECT_TIMEOUT_MS = 10_000L

/** Control messages on the `ctl` channel (or `signal type:"ctl"` in relay mode). */
sealed interface Ctl {
    data class Offer(val id: String, val name: String, val size: Long, val mime: String) : Ctl
    data class Accept(val id: String) : Ctl
    data class Done(val id: String) : Ctl
    data class Received(val id: String) : Ctl
    data class Cancel(val id: String) : Ctl
    data object Close : Ctl
}

private val FILE_ID = Regex("[A-Za-z0-9]{12}")

fun ctlJson(m: Ctl): JSONObject = when (m) {
    is Ctl.Offer -> JSONObject().put("t", "offer").put("id", m.id).put("name", m.name).put("size", m.size).put("mime", m.mime)
    is Ctl.Accept -> JSONObject().put("t", "accept").put("id", m.id)
    is Ctl.Done -> JSONObject().put("t", "done").put("id", m.id)
    is Ctl.Received -> JSONObject().put("t", "received").put("id", m.id)
    is Ctl.Cancel -> JSONObject().put("t", "cancel").put("id", m.id)
    Ctl.Close -> JSONObject().put("t", "close")
}

fun encodeCtl(m: Ctl): String = ctlJson(m).toString()

/** Null on bad JSON, an unknown `t`, missing fields, or more than 4096 bytes. */
fun parseCtl(s: String): Ctl? {
    if (s.toByteArray().size > 4096) return null
    val o = try { JSONObject(s) } catch (_: Exception) { return null }
    val t = o.opt("t")
    if (t == "close") return Ctl.Close
    val id = o.opt("id") as? String ?: return null
    if (!FILE_ID.matches(id)) return null
    return when (t) {
        "accept" -> Ctl.Accept(id)
        "done" -> Ctl.Done(id)
        "received" -> Ctl.Received(id)
        "cancel" -> Ctl.Cancel(id)
        "offer" -> {
            val name = o.opt("name") as? String ?: return null
            val size = when (val v = o.opt("size")) { is Int -> v.toLong(); is Long -> v; else -> return null }
            val mime = o.opt("mime") as? String ?: return null
            if (name.length > 255 || size < 0) null else Ctl.Offer(id, name, size, mime)
        }
        else -> null
    }
}

private const val ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
private val random = SecureRandom()

fun newFileId(): String = String(CharArray(12) { ID_CHARS[random.nextInt(ID_CHARS.length)] })

/** [start, end) pieces of [size] bytes, [step] at a time. */
fun sliceRanges(size: Long, step: Int): List<LongRange> =
    (0 until size step step.toLong()).map { it until minOf(it + step, size) }

/** Counts the bytes of an incoming file against its announced size. */
class Incoming(private val size: Long) {
    var got = 0L
        private set

    /** False when this would go past the announced size. */
    fun add(n: Int): Boolean {
        if (got + n > size) return false
        got += n
        return true
    }

    fun complete(): Boolean = got == size
}

private val BAD_CHARS = Regex("[/\\\\:\\u0000-\\u001f\\u007f]")

fun cleanFileName(name: String, taken: Set<String>): String {
    var n = name.replace(BAD_CHARS, "_").trimStart('.', ' ')
    val dot = n.lastIndexOf('.')
    val ext = if (dot > 0 && n.length - dot <= 20) n.substring(dot) else "" // a 300-char "extension" is not one
    if (n.length > 200) n = n.take(maxOf(0, 200 - ext.length)) + ext
    if (n.isEmpty()) n = "file"
    if (n !in taken) return n
    val e = n.lastIndexOf('.')
    val base = if (e > 0) n.substring(0, e) else n
    val x = if (e > 0) n.substring(e) else ""
    return generateSequence(2) { it + 1 }.map { "$base ($it)$x" }.first { it !in taken }
}

fun shouldPause(buffered: Long): Boolean = buffered > HIGH_WATER

fun pendingCopy(name: String, reason: String): String = when (reason) {
    "busy" -> "$name is receiving from someone else"
    "timeout" -> "$name didn't answer"
    else -> "$name declined"
}

/** Bytes per second over the last 2 seconds. */
class Speed(private val now: () -> Long) {
    private val events = ArrayDeque<Pair<Long, Long>>()

    @Synchronized fun add(bytes: Long) { events.addLast(now() to bytes) }

    @Synchronized fun perSecond(): Long {
        val from = now() - 2000
        while (events.isNotEmpty() && events.first().first < from) events.removeFirst()
        return events.sumOf { it.second } / 2
    }
}

/** Runs suspend steps one after another in call order (relay-mode signals race over parallel POSTs otherwise). Mutex waiters are first in, first out. */
class Serial {
    private val lock = Mutex()
    suspend operator fun <T> invoke(f: suspend () -> T): T = lock.withLock { f() }
}

interface RelayRow {
    val outgoing: Boolean
    val active: Boolean
    val relayStarted: Boolean
}

/** Receive rows accepted before the switch to relay: re-send accept and start relay GETs for them. */
fun <T : RelayRow> relayResumes(rows: Iterable<T>): List<T> = rows.filter { !it.outgoing && it.active && !it.relayStarted }

/** Contract close order: ctl close, then bye, then close the connection (even when a step fails). */
suspend fun closeSequence(sendClose: suspend () -> Unit, bye: suspend () -> Unit, closePc: suspend () -> Unit) {
    try {
        sendClose()
        bye()
    } catch (e: Exception) {
        if (e is CancellationException) throw e
    } finally {
        closePc()
    }
}

/** How long an unexpected ctl close waits for a close/bye before it counts as the partner leaving. */
const val CLOSE_GRACE_MS = 2000L
