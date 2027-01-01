package com.chandrabindu.home.ui.tv.games

import android.content.Context
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.UUID

/** Game Nights is on the TV: the house's "can't reach your home" screen stays away, a game carries on by itself once the hub is back. */
object GamesOpen { var now by mutableStateOf(false) }

/** Game Nights from opening to leaving: the line to the hub, and everything that shows, sounds and answers the remote. */
class GamesSession(context: Context, base: String, token: String, private val onLeave: () -> Unit) {
    enum class Phase { LOADING, OPEN, FAILED, FULL, OLD_HUB, AWAY }

    var phase by mutableStateOf(Phase.LOADING)
        private set
    /** The line has been down for a while. */
    var lost by mutableStateOf(false)
        private set

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val prefs = context.getSharedPreferences("games", Context.MODE_PRIVATE)
    private val clocks = Clocks()
    private val files = GamesFiles(context.applicationContext, base, token, scope) { view.postInvalidate() }
    private val sound = GamesSound(context.applicationContext, files, scope)
    private val link: GamesLink = GamesLink(files, UUID.randomUUID().toString(), clocks, scope, { prefs.getString(KEEP, null) }, object : GamesLink.On {
        override fun coming(m: Message) = ask(m)
        override fun open(yes: Boolean) = lineIs(yes)
        override fun refused(code: Int) { if (phase == Phase.LOADING) end(when (code) { 404 -> Phase.OLD_HUB; 403 -> Phase.AWAY; else -> Phase.FULL }) }
        override fun backAlone() = onLeave()
    })
    val view: SceneView = SceneView(context, files, clocks, object : SceneView.Said {
        override fun press(id: Int) = link.press(id)
        override fun focus(id: Int) = link.focus(id)
    })
    private var losing: Job? = null

    init {
        scope.launch {
            for (h in link.messages) {
                waitFor(h)
                show(h.m)
            }
        }
        scope.launch {
            delay(10_000)
            // A slow hub that did answer gets longer to draw its first page.
            if (link.isOpen) delay(15_000)
            if (phase == Phase.LOADING) end(Phase.FAILED)
        }
    }

    /** Asks for the pictures and fonts of a message that isn't shown yet. */
    private fun ask(m: Message) {
        for (n in m.set.values) when (n) {
            is PicNode -> n.src?.let { n.pic = files.picture(it, n.w, n.h) }
            is TextNode -> files.font(n.f)
            else -> Unit
        }
    }

    /** At most half a second for pictures and 3 s for fonts, counted from when it came, so a slow one doesn't hold up all after it. */
    private suspend fun waitFor(h: Heard) {
        val past = SystemClock.uptimeMillis() - h.at
        val set = h.m.set.values
        withTimeoutOrNull((3_000 - past).coerceAtLeast(1)) { for (n in set) if (n is TextNode) files.font(n.f)?.await() }
        withTimeoutOrNull((500 - (SystemClock.uptimeMillis() - h.at)).coerceAtLeast(1)) { for (n in set) if (n is PicNode) n.pic?.done?.await() }
    }

    private fun show(m: Message) {
        if (m.failed) return end(Phase.FAILED)
        if (m.leave) return onLeave()
        m.keep?.let { prefs.edit().putString(KEEP, it).apply() }
        view.show(m)
        if (view.stage.top != null && phase == Phase.LOADING) phase = Phase.OPEN
        if (m.quiet) sound.quiet()
        // By the hub's clock, as what is seen is, however long the message was held.
        for (s in m.play) sound.play(s.src, m.now?.let { clocks.local(it + s.wait) } ?: (SystemClock.uptimeMillis() + s.wait))
        if (m.tune) sound.music(m.music)
        m.say?.let(sound::say)
    }

    private fun lineIs(open: Boolean) {
        if (open) {
            losing?.cancel()
            losing = null
            lost = false
        } else if (losing == null) losing = scope.launch { delay(10_000); lost = true }
    }

    private fun end(why: Phase) {
        phase = why
        link.stop()
        sound.music(null)
        sound.quiet()
    }

    /** Back is the page's own: it pauses a game, closes a sheet, or leaves from the first page. Without a hub to ask it just leaves. */
    fun back() = if (link.isOpen && phase == Phase.OPEN) link.back() else onLeave()

    /** Behind another app nothing sounds and nothing is fetched. The same page is asked for again on the way back. */
    fun inFront(yes: Boolean) {
        sound.inFront(yes)
        if (yes && phase in setOf(Phase.LOADING, Phase.OPEN)) link.start() else {
            link.stop()
            losing?.cancel()
            losing = null
        }
    }

    fun close() {
        link.stop()
        link.bye()
        sound.close()
        files.close()
        scope.cancel()
    }

    private companion object { const val KEEP = "keep" }
}
