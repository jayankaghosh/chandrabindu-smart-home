package com.chandrabindu.home.ui.tv.games

import android.graphics.Bitmap
import android.graphics.Path
import kotlinx.coroutines.CompletableDeferred
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

// A Game Nights page as the hub sends it: plain things, each with a place (lib/tvScreens/README.md says what they mean).

/** A picture on its way from the hub. [done] also when it can't be had. */
class Pic {
    @Volatile var bitmap: Bitmap? = null
    val done = CompletableDeferred<Unit>()
}

/** Places over time: across, down, wider, taller, turned (degrees), how solid. [t0] is on the hub's clock. */
class Track(private val t0: Double, private val t: DoubleArray, val f: Array<FloatArray>, private val loop: Boolean) {
    /** Puts where it is at [now] into [out]. Returns until when it stays there: [now] while it moves, infinity once it is over. */
    fun at(now: Double, out: FloatArray): Double {
        val end = t.last()
        var from = t0
        if (loop && end > 0 && now > t0) from += end * Math.floor((now - t0) / end)
        val x = now - from
        if (x < t[0]) return still(f[0], out, from + t[0])
        if (x >= end) return still(f.last(), out, Double.POSITIVE_INFINITY)
        var lo = 0
        var hi = t.size - 1
        while (hi - lo > 1) {
            val mid = (lo + hi) / 2
            if (t[mid] <= x) lo = mid else hi = mid
        }
        val a = f[lo]
        val b = f[hi]
        if (a.contentEquals(b)) return still(a, out, from + t[hi])
        val part = ((x - t[lo]) / max(t[hi] - t[lo], 0.001)).toFloat()
        for (i in 0 until 6) out[i] = a[i] + (b[i] - a[i]) * part
        return now
    }

    private fun still(p: FloatArray, out: FloatArray, until: Double): Double {
        p.copyInto(out)
        return until
    }
}

/** Where a thing that scrolls has got to. [top]: where it is on the page; [reach]: how tall what is in it is. */
class Scroller {
    var top = 0f
        private set
    var h = 0f
        private set
    private var reach = 0f
    var to = 0f
        private set
    private var from = 0f
    private var since = 0L

    fun go(y: Float, now: Long) {
        val next = y.coerceIn(0f, max(0f, reach - h))
        if (next == to) return
        from = at(now)
        to = next
        since = now
    }

    fun fit(top: Float, h: Float, reach: Float) {
        this.top = top
        this.h = h
        this.reach = reach
        // What is in it became shorter.
        if (to > max(0f, reach - h)) to = max(0f, reach - h)
    }

    fun moving(now: Long) = from != to && now - since < MS
    fun at(now: Long): Float {
        val p = ((now - since).toFloat() / MS).coerceIn(0f, 1f)
        return if (p >= 1f) to else from + (to - from) * (1 - (1 - p) * (1 - p))
    }

    private companion object { const val MS = 180L }
}

/** What a button looks like with the remote on it. [ring]: x, y, w, h, how round, how thick. */
class Look(val ring: FloatArray?, val ringColor: Int, val bg: Int?, val ink: Int?)

class Stroke(val color: Int, val width: Float, val at: FloatArray) {
    var path: Path? = null
    fun same(o: Stroke) = color == o.color && width == o.width && at.contentEquals(o.at)
}

sealed class Node(val x: Float, val y: Float, val w: Float, val h: Float) {
    /** What the view worked out for drawing it. */
    @JvmField var kept: Any? = null
}

class BoxNode(x: Float, y: Float, w: Float, h: Float, val c: Int, val r: Float, val edge: Float, val edgeColor: Int) : Node(x, y, w, h)
class TextNode(x: Float, y: Float, w: Float, h: Float, val s: String, val f: String, val z: Float, val c: Int, val a: Char, val e: Float) : Node(x, y, w, h)

/** [src] over the whole of it, once [pic] is here; until then what it [was]. */
sealed class PicNode(x: Float, y: Float, w: Float, h: Float, val src: String?) : Node(x, y, w, h) {
    var pic: Pic? = null
    var was: PicNode? = null
    val ready get() = src == null || pic?.bitmap != null
}
class ImgNode(x: Float, y: Float, w: Float, h: Float, src: String, val r: Float) : PicNode(x, y, w, h, src)
class InkNode(x: Float, y: Float, w: Float, h: Float, src: String?, val l: Array<Stroke>) : PicNode(x, y, w, h, src)

class GroupNode(
    x: Float, y: Float, w: Float, h: Float, val id: Int, val kids: Array<String>,
    val m: FloatArray?, val t: Track?, val clip: Boolean, val r: Float, val scroll: Float, val go: Look?,
) : Node(x, y, w, h) {
    // Worked out by Stage once a whole message is in.
    val nodes = arrayOfNulls<Node>(kids.size)
    /** The one kid that is the button's own box. */
    var own = -1
    var scroller: Scroller? = null
    /** Everything in it that can be seen, from its own corner, wherever its tracks take things: left, top, right, bottom. */
    val ext = FloatArray(4)
    var overlaps = false
}

class Spot(val id: Int, val x: Float, val y: Float, val w: Float, val h: Float, val first: Boolean = false, val last: Boolean = false, val scroll: Int = NONE, val tell: Boolean = false)

const val NONE = -1

class Sound(val src: String, val wait: Long)
class Music(val src: String, val loud: Float)
class FocusNews(val page: String, val spots: List<Spot>, val to: Int)

/** One message from the hub (FromTv in lib/tvScreens/talk.ts). [tune]: something was said about the music; null music is none. */
class Message(
    val all: Boolean, val set: Map<String, Node>, val del: List<String>, val focus: FocusNews?, val now: Double?,
    val play: List<Sound>, val quiet: Boolean, val tune: Boolean, val music: Music?, val say: String?, val keep: String?,
    val leave: Boolean, val failed: Boolean,
) {
    companion object {
        /** null when it can't be read. A node of a kind or shape this app doesn't know is left out. */
        fun parse(text: String): Message? = runCatching {
            val o = JSONObject(text)
            val set = HashMap<String, Node>()
            o.optJSONObject("set")?.let { s -> for (id in s.keys()) runCatching { node(id, s.getJSONObject(id)) }.getOrNull()?.let { set[id] = it } }
            // One that was known and has become something this app doesn't know must not stay as it was.
            val lost = o.optJSONObject("set")?.keys()?.asSequence()?.filter { it !in set }?.toList().orEmpty()
            Message(
                o.has("all"), set, o.optJSONArray("del").strings() + lost, o.optJSONObject("focus")?.let(::focus), o.optDouble("now").takeUnless { it.isNaN() },
                o.optJSONArray("play").objects().map { Sound(it.optString("src"), it.optLong("in")) }, o.has("quiet"),
                o.has("music"), o.optJSONObject("music")?.let { Music(it.optString("src"), it.optDouble("loud", 0.0).toFloat().coerceIn(0f, 1f)) },
                o.optString("say").ifEmpty { null }, o.optJSONObject("keep")?.toString(), o.has("leave"), o.has("failed"),
            )
        }.getOrNull()

        private fun focus(o: JSONObject) = FocusNews(
            o.optString("page"),
            o.optJSONArray("spots").objects().map {
                Spot(it.getInt("id"), it.f("x"), it.f("y"), it.f("w"), it.f("h"), it.has("first"), it.has("last"), it.optInt("scroll", NONE), it.has("tell"))
            },
            o.optInt("to", NONE),
        )

        private fun node(id: String, o: JSONObject): Node? {
            val x = o.f("x")
            val y = o.f("y")
            val w = o.f("w")
            val h = o.f("h")
            return when (o.optString("k")) {
                "box" -> {
                    val b = o.optJSONArray("b")
                    BoxNode(x, y, w, h, color(o.optString("c")), o.f("r"), b?.getDouble(0)?.toFloat() ?: 0f, color(b?.getString(1)))
                }
                "img" -> ImgNode(x, y, w, h, o.getString("src"), o.f("r"))
                "text" -> TextNode(x, y, w, h, o.getString("s"), o.optString("f"), o.f("z"), color(o.optString("c")), o.optString("a").firstOrNull() ?: 'l', o.f("e"))
                "ink" -> InkNode(x, y, w, h, o.optString("src").ifEmpty { null }, o.optJSONArray("l").let { l ->
                    Array(l?.length() ?: 0) { i -> l!!.getJSONArray(i).let { s -> Stroke(color(s.getString(0)), s.getDouble(1).toFloat(), FloatArray((s.length() - 2) / 2 * 2) { s.getDouble(it + 2).toFloat() }) } }
                })
                "g" -> GroupNode(
                    x, y, w, h, id.toIntOrNull() ?: NONE - 1, o.optJSONArray("kids").strings().toTypedArray(),
                    o.optJSONArray("m")?.let(::pose), o.optJSONObject("t")?.let(::track), o.has("clip"), o.f("r"), o.f("scroll"), o.optJSONObject("go")?.let(::look),
                )
                else -> null
            }
        }

        private fun look(o: JSONObject): Look {
            val r = o.optJSONArray("ring")
            return Look(r?.let { a -> FloatArray(6) { a.getDouble(it).toFloat() } }, color(r?.getString(6)), o.optString("bg").ifEmpty { null }?.let(::color), o.optString("ink").ifEmpty { null }?.let(::color))
        }

        private fun pose(a: JSONArray) = FloatArray(6) { a.getDouble(it).toFloat() }

        private fun track(o: JSONObject): Track? {
            val t = o.optJSONArray("t") ?: return null
            val f = o.optJSONArray("f") ?: return null
            if (t.length() == 0 || t.length() != f.length()) return null
            return Track(o.getDouble("t0"), DoubleArray(t.length()) { t.getDouble(it) }, Array(f.length()) { pose(f.getJSONArray(it)) }, o.has("loop"))
        }

        /** #rgb, #rrggbb or #rrggbbaa, as Android counts colours. Anything else isn't seen. */
        fun color(s: String?): Int {
            val d = s?.takeIf { it.startsWith("#") }?.drop(1)?.let { if (it.length == 3) it.map { c -> "$c$c" }.joinToString("") else it } ?: return 0
            val v = d.toLongOrNull(16) ?: return 0
            return when (d.length) {
                6 -> (v or 0xff000000).toInt()
                8 -> ((v ushr 8) or ((v and 0xff) shl 24)).toInt()
                else -> 0
            }
        }

        private fun JSONObject.f(k: String) = optDouble(k, 0.0).toFloat()
        private fun JSONArray?.strings() = this?.let { a -> List(a.length()) { a.getString(it) } }.orEmpty()
        private fun JSONArray?.objects() = this?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) } }.orEmpty()
    }
}

/** Everything on the page now. */
class Stage {
    private var nodes = HashMap<String, Node>()
    private val scrollers = HashMap<Int, Scroller>()
    var top: GroupNode? = null
        private set
    val size get() = nodes.size

    operator fun get(id: String) = nodes[id]
    fun scroller(id: Int) = scrollers[id]

    fun apply(m: Message) {
        val old = nodes
        if (m.all) nodes = HashMap()
        for (id in m.del) nodes.remove(id)
        for ((id, n) in m.set) {
            val o = old[id]
            if (n is PicNode && o is PicNode && o !== n) {
                n.was = if (o.ready) o else o.was
                o.was = null
            }
            if (n is InkNode && o is InkNode) for (i in n.l.indices) o.l.firstOrNull { it.same(n.l[i]) }?.let { n.l[i] = it }
            nodes[id] = n
        }
        if (!m.all && m.set.isEmpty() && m.del.isEmpty()) return
        val scrolling = HashSet<Int>()
        top = nodes["top"] as? GroupNode
        top?.let { link(it, 0f, 0, scrolling) }
        scrollers.keys.retainAll(scrolling)
    }

    private fun link(g: GroupNode, pageY: Float, depth: Int, scrolling: MutableSet<Int>) {
        val e = g.ext
        e[0] = 0f; e[1] = 0f; e[2] = g.w; e[3] = g.h
        if (g.scroll > 0) {
            scrolling += g.id
            g.scroller = scrollers.getOrPut(g.id) { Scroller() }.apply { fit(pageY, g.h, g.scroll) }
        }
        for (i in g.kids.indices) {
            val k = nodes[g.kids[i]]
            // A thing inside itself would never end.
            g.nodes[i] = if (depth >= DEEP && k is GroupNode) null else k
            if (g.go != null && k is BoxNode && g.kids[i] == "${g.id}b") g.own = i
            if (k is GroupNode && depth < DEEP) {
                link(k, pageY + k.y, depth + 1, scrolling)
                if (!g.clip) grow(e, k)
            } else if (k != null && !g.clip) grow(e, k.x, k.y, k.x + k.w, k.y + k.h)
        }
        g.go?.ring?.let { grow(e, it[0], it[1], it[0] + it[2], it[1] + it[3]) }
        g.overlaps = overlaps(g)
    }

    /** Makes room for a group wherever it goes. */
    private fun grow(e: FloatArray, k: GroupNode) {
        val poses = k.t?.f
        if (poses != null) for (p in poses) grow(e, k, p) else grow(e, k, k.m)
    }

    private fun grow(e: FloatArray, k: GroupNode, p: FloatArray?) {
        val b = k.ext
        if (p == null) return grow(e, k.x + b[0], k.y + b[1], k.x + b[2], k.y + b[3])
        val turn = Math.toRadians(p[4].toDouble())
        val c = abs(cos(turn)).toFloat()
        val s = abs(sin(turn)).toFloat()
        // How far it reaches from its middle, the same each way: roomy, but never too little.
        val rx = max(abs(b[0] - k.w / 2), abs(b[2] - k.w / 2)) * abs(p[2])
        val ry = max(abs(b[1] - k.h / 2), abs(b[3] - k.h / 2)) * abs(p[3])
        val cx = k.x + k.w / 2 + p[0]
        val cy = k.y + k.h / 2 + p[1]
        // Halfway between two turns it can reach further than at either.
        val dx = if (k.t != null && p[4] != 0f) rx + ry else rx * c + ry * s
        val dy = if (k.t != null && p[4] != 0f) rx + ry else rx * s + ry * c
        grow(e, cx - dx, cy - dy, cx + dx, cy + dy)
    }

    private fun grow(e: FloatArray, l: Float, t: Float, r: Float, b: Float) {
        e[0] = min(e[0], l); e[1] = min(e[1], t); e[2] = max(e[2], r); e[3] = max(e[3], b)
    }

    private fun overlaps(g: GroupNode): Boolean {
        val n = g.nodes
        if (n.size > 24) return true
        for (i in n.indices) for (j in 0 until i) {
            val a = n[i] ?: continue
            val b = n[j] ?: continue
            // What moves may come over anything.
            if ((a as? GroupNode)?.t != null || (b as? GroupNode)?.t != null) return true
            if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) return true
        }
        return false
    }

    private companion object { const val DEEP = 60 }
}
