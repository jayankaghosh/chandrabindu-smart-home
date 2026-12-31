package com.chandrabindu.home.ui.tv.games

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.os.Build
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.view.animation.AnimationUtils
import kotlin.math.max
import kotlin.math.min

/**
 * Draws a whole Game Nights page itself, from `top` down, and moves the remote's focus over it. Nothing is made while
 * drawing: what a thing needs is worked out the first time it is drawn and kept with it. A frame is drawn only when
 * something changed or while something moves.
 */
@SuppressLint("ViewConstructor")
class SceneView(context: Context, private val files: GamesFiles, private val clocks: Clocks, private val said: Said) : View(context) {
    interface Said {
        fun press(id: Int)
        fun focus(id: Int)
    }

    val stage = Stage()
    private val remote = Remote(stage::scroller)

    init {
        isFocusable = true
        isFocusableInTouchMode = true
        defaultFocusHighlightEnabled = false
        keepScreenOn = true
    }

    fun show(m: Message) {
        stage.apply(m)
        m.focus?.let { f -> refocus { remote.take(f, SystemClock.uptimeMillis()) } }
        invalidate()
    }

    private inline fun refocus(change: () -> Unit) {
        val was = remote.on
        change()
        if (remote.on != was) remote.spot?.takeIf { it.tell }?.let { said.focus(it.id) }
        invalidate()
    }

    // region the remote

    override fun onKeyDown(code: Int, event: KeyEvent): Boolean {
        val now = SystemClock.uptimeMillis()
        when (code) {
            KeyEvent.KEYCODE_DPAD_LEFT -> refocus { remote.arrow(-1, 0, now) }
            KeyEvent.KEYCODE_DPAD_RIGHT -> refocus { remote.arrow(1, 0, now) }
            KeyEvent.KEYCODE_DPAD_UP -> refocus { remote.arrow(0, -1, now) }
            KeyEvent.KEYCODE_DPAD_DOWN -> refocus { remote.arrow(0, 1, now) }
            in OK -> if (event.repeatCount == 0 && remote.on != NONE) said.press(remote.on)
            else -> return super.onKeyDown(code, event)
        }
        return true
    }

    override fun onKeyUp(code: Int, event: KeyEvent) = code in OK || super.onKeyUp(code, event)

    // endregion

    // region drawing

    private var frame = 0L
    private var hubNow = 0.0
    /** When something will next look different, on the hub's clock. */
    private var next = Double.POSITIVE_INFINITY
    private val poses = Array(80) { FloatArray(6) }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val plain = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val box = RectF()
    private val later = Runnable { invalidate() }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        if (w > 0 && h > 0) files.scale = min(w / W, h / H)
    }

    override fun onDraw(c: Canvas) {
        val top = stage.top ?: return
        val k = min(width / W, height / H)
        // The moment this frame is shown, not the one it is drawn: what moves then moves evenly.
        frame = AnimationUtils.currentAnimationTimeMillis()
        hubNow = clocks.hub(frame)
        next = Double.POSITIVE_INFINITY
        c.save()
        c.translate((width - W * k) / 2, (height - H * k) / 2)
        c.scale(k, k)
        c.clipRect(0f, 0f, W, H)
        group(c, top, 1f, 0)
        c.restore()
        removeCallbacks(later)
        if (next <= hubNow) postInvalidateOnAnimation() else if (next < hubNow + 3_600_000) postDelayed(later, (next - hubNow).toLong().coerceAtLeast(1))
    }

    private fun group(c: Canvas, g: GroupNode, above: Float, depth: Int) {
        var pose = g.m
        if (g.t != null) {
            pose = poses[depth]
            next = min(next, g.t.at(hubNow, pose))
        }
        var solid = above
        if (pose != null) solid *= pose[5].coerceIn(0f, 1f)
        if (solid < 0.004f || (pose != null && (pose[2] == 0f || pose[3] == 0f))) return
        val e = g.ext
        val whole = c.save()
        c.translate(g.x, g.y)
        if (pose != null) {
            c.translate(pose[0] + g.w / 2, pose[1] + g.h / 2)
            if (pose[4] != 0f) c.rotate(pose[4])
            if (pose[2] != 1f || pose[3] != 1f) c.scale(pose[2], pose[3])
            c.translate(-g.w / 2, -g.h / 2)
        }
        @Suppress("DEPRECATION") // the newer one needs Android 11
        if (c.quickReject(e[0], e[1], e[2], e[3], Canvas.EdgeType.AA)) return c.restoreToCount(whole)
        // Things over each other are seen through together; otherwise each by itself is the same and costs much less.
        if (solid < 0.996f && g.overlaps) {
            c.saveLayerAlpha(e[0], e[1], e[2], e[3], (solid * 255).toInt())
            solid = 1f
        }
        val inside = if (g.clip || g.scroller != null) c.save() else NONE
        if (g.clip) if (g.r > 0) c.clipPath(rounded(g)) else c.clipRect(0f, 0f, g.w, g.h)
        g.scroller?.let {
            if (it.moving(frame)) next = hubNow
            c.translate(0f, -it.at(frame))
        }
        val look = if (g.go != null && g.id == remote.on) g.go else null
        if (look?.bg != null && g.own < 0) rect(c, 0f, 0f, g.w, g.h, look.ring?.let { max(0f, it[4] + it[0]) } ?: g.r, look.bg, solid)
        for (i in g.nodes.indices) when (val n = g.nodes[i]) {
            is GroupNode -> group(c, n, solid, depth + 1)
            is BoxNode -> {
                val color = if (i == g.own && look?.bg != null) look.bg else n.c
                rect(c, n.x, n.y, n.w, n.h, n.r, color, solid)
                if (n.edge > 0) edge(c, n.x, n.y, n.w, n.h, n.r, n.edge, n.edgeColor, solid)
            }
            is TextNode -> text(c, n, look?.ink ?: n.c, solid)
            is ImgNode -> image(c, n, solid)
            is InkNode -> ink(c, n, solid)
            null -> Unit
        }
        if (inside != NONE) c.restoreToCount(inside)
        look?.ring?.let { edge(c, it[0], it[1], it[2], it[3], it[4], it[5], look.ringColor, solid) }
        c.restoreToCount(whole)
    }

    private fun seen(color: Int, solid: Float) = if (solid >= 1f) color else (color and 0xffffff) or (((color ushr 24) * solid).toInt() shl 24)

    private fun rect(c: Canvas, x: Float, y: Float, w: Float, h: Float, r: Float, color: Int, solid: Float) {
        if (color ushr 24 == 0) return
        fill.color = seen(color, solid)
        if (r > 0) c.drawRoundRect(x, y, x + w, y + h, min(r, w / 2), min(r, h / 2), fill) else c.drawRect(x, y, x + w, y + h, fill)
    }

    /** A line of [d] thick just inside the box. */
    private fun edge(c: Canvas, x: Float, y: Float, w: Float, h: Float, r: Float, d: Float, color: Int, solid: Float) {
        if (color ushr 24 == 0) return
        line.color = seen(color, solid)
        line.strokeWidth = d
        val o = d / 2
        val round = min(r, min(w, h) / 2) - o
        if (round > 0) c.drawRoundRect(x + o, y + o, x + w - o, y + h - o, round, round, line) else c.drawRect(x + o, y + o, x + w - o, y + h - o, line)
    }

    private fun rounded(g: GroupNode): Path = g.kept as? Path ?: Path().also {
        val r = min(g.r, min(g.w, g.h) / 2)
        it.addRoundRect(0f, 0f, g.w, g.h, r, r, Path.Direction.CW)
        g.kept = it
    }

    private class Words(val paint: Paint, val x: Float, val y: Float, val fonts: Int)
    private val paints = HashMap<String, Paint>()
    private var paintsFonts = 0

    private fun text(c: Canvas, n: TextNode, color: Int, solid: Float) {
        val fonts = files.fontsHere
        var k = n.kept as? Words
        if (k == null || k.fonts != fonts) {
            if (paintsFonts != fonts || paints.size > 200) paints.clear()
            paintsFonts = fonts
            val p = paints.getOrPut("${n.f}|${n.z}|${n.e}") {
                Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG or Paint.LINEAR_TEXT_FLAG).apply {
                    hinting = Paint.HINTING_OFF
                    typeface = files.typeface(n.f)
                    textSize = n.z
                    if (n.e != 0f && n.z > 0) letterSpacing = n.e / n.z
                }
            }
            // A browser puts the room after each letter. Android put half of it on either side, and since 15 none at the ends.
            val new = Build.VERSION.SDK_INT >= 35
            val wide = if (n.a == 'l') 0f else p.measureText(n.s) + if (new) n.e else 0f
            val x = n.x + when (n.a) { 'c' -> (n.w - wide) / 2; 'r' -> n.w - wide; else -> 0f } - if (new) 0f else n.e / 2
            k = Words(p, x, n.y - p.fontMetrics.ascent, fonts)
            n.kept = k
        }
        k.paint.color = seen(color, solid)
        c.drawText(n.s, k.x, k.y, k.paint)
    }

    private class Shown(val bitmap: Bitmap, val from: Rect, val round: Paint?)

    private fun image(c: Canvas, n: ImgNode, solid: Float) {
        val b = n.pic?.bitmap
        if (b == null) {
            (n.was as? ImgNode)?.let { image(c, it, solid) }
            return
        }
        n.was = null
        val k = (n.kept as? Shown)?.takeIf { it.bitmap === b } ?: shown(n, b).also { n.kept = it }
        val alpha = (solid * 255).toInt()
        box.set(n.x, n.y, n.x + n.w, n.y + n.h)
        if (k.round != null) {
            k.round.alpha = alpha
            val r = min(n.r, min(n.w, n.h) / 2)
            c.drawRoundRect(box, r, r, k.round)
        } else {
            plain.alpha = alpha
            c.drawBitmap(b, k.from, box, plain)
        }
    }

    /** Fills its place; what sticks out on two sides is left off, as much on one as on the other. */
    private fun shown(n: ImgNode, b: Bitmap): Shown {
        val k = max(n.w / b.width, n.h / b.height)
        val cutX = (b.width - n.w / k) / 2
        val cutY = (b.height - n.h / k) / 2
        val round = if (n.r <= 0) null else Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG).apply {
            shader = BitmapShader(b, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(Matrix().apply { setScale(k, k); postTranslate(n.x - cutX * k, n.y - cutY * k) })
            }
        }
        return Shown(b, Rect(Math.round(cutX), Math.round(cutY), Math.round(b.width - cutX), Math.round(b.height - cutY)), round)
    }

    private fun ink(c: Canvas, n: InkNode, solid: Float) {
        // The older strokes are in a picture that is still coming: those of before are all there.
        if (!n.ready) (n.was as? InkNode)?.let { ink(c, it, solid) } else n.was = null
        c.save()
        c.clipRect(n.x, n.y, n.x + n.w, n.y + n.h)
        n.pic?.bitmap?.let {
            plain.alpha = (solid * 255).toInt()
            box.set(n.x, n.y, n.x + n.w, n.y + n.h)
            c.drawBitmap(it, null, box, plain)
        }
        c.translate(n.x, n.y)
        for (s in n.l) {
            pen.color = seen(s.color, solid)
            pen.strokeWidth = s.width
            c.drawPath(s.path ?: pathOf(s.at).also { s.path = it }, pen)
        }
        c.restore()
    }

    private fun pathOf(p: FloatArray) = Path().apply {
        if (p.size < 2) return@apply
        moveTo(p[0], p[1])
        // A dot is a line too short to see, with round ends.
        if (p.size < 4) lineTo(p[0] + 0.1f, p[1])
        for (i in 2 until p.size - 1 step 2) lineTo(p[i], p[i + 1])
    }

    // endregion

    private companion object {
        const val W = 1280f
        const val H = 720f
        val OK = setOf(KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_BUTTON_A)
    }
}
