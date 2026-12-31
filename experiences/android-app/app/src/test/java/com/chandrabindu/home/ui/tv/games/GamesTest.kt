package com.chandrabindu.home.ui.tv.games

import android.graphics.Bitmap
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class GamesTest {
    private fun msg(json: String) = Message.parse(json)!!

    // region messages and the page

    @Test fun readsEveryKindAndLeavesOutWhatItDoesNotKnow() {
        val m = msg(
            """{"all":1,"now":1000,"new":{"x":1},"set":{
            "top":{"k":"g","x":0,"y":0,"w":1280,"h":720,"kids":["1","2","3","4","5","6"],"clip":1},
            "1":{"k":"box","x":1,"y":2,"w":3,"h":4,"c":"#ff000080","r":5,"b":[2,"#fff"],"later":true},
            "2":{"k":"img","x":0,"y":0,"w":10,"h":10,"src":"/a"},
            "3":{"k":"text","x":0,"y":0,"w":10,"h":10,"s":"Hi","f":"bungee","z":20,"c":"#010203","a":"c"},
            "4":{"k":"ink","x":0,"y":0,"w":10,"h":10,"l":[["#000000",3,1,2,3,4],["#000000",3,1,2]]},
            "5":{"k":"film","x":0,"y":0,"w":10,"h":10},
            "6":{"k":"img","x":0,"y":0}}}""",
        )
        assertEquals(setOf("top", "1", "2", "3", "4"), m.set.keys)
        val b = m.set["1"] as BoxNode
        assertEquals(0x80ff0000.toInt(), b.c)
        assertEquals(0xffffffff.toInt(), b.edgeColor)
        assertEquals(4, (m.set["4"] as InkNode).l[0].at.size)
        assertFalse(m.tune)
        assertNull(Message.parse("not json"))
    }

    @Test fun noMusicIsNotTheSameAsNothingSaidAboutIt() {
        assertTrue(msg("""{"music":null}""").let { it.tune && it.music == null })
        assertEquals("/games/music/uno.m4a", msg("""{"music":{"src":"/games/music/uno.m4a","loud":0.3}}""").music?.src)
        assertFalse(msg("""{"quiet":1}""").tune)
    }

    private fun page(vararg kids: String) = """"top":{"k":"g","x":0,"y":0,"w":1280,"h":720,"kids":[${kids.joinToString { "\"$it\"" }}]}"""
    private fun box(id: String, x: Int) = """"$id":{"k":"box","x":$x,"y":0,"w":10,"h":10,"c":"#ffffff"}"""

    @Test fun appliesInOrder() {
        val s = Stage()
        s.apply(msg("""{"all":1,"set":{${page("1", "2")},${box("1", 1)},${box("2", 2)}}}"""))
        s.apply(msg("""{"set":{${box("1", 5)}}}"""))
        // A group that wasn't sent again finds the new one.
        assertEquals(5f, s.top!!.nodes[0]!!.x)
        s.apply(msg("""{"del":["2"]}"""))
        assertNull(s.top!!.nodes[1])
        // Named before it is there: drawn once it comes.
        s.apply(msg("""{"set":{${page("1", "9")}}}"""))
        assertNull(s.top!!.nodes[1])
        s.apply(msg("""{"set":{${box("9", 3)}}}"""))
        assertNotNull(s.top!!.nodes[1])
        // What it was becomes a kind this app doesn't know.
        s.apply(msg("""{"set":{"9":{"k":"film"}}}"""))
        assertNull(s.top!!.nodes[1])
        s.apply(msg("""{"all":1,"set":{${page("3")},${box("3", 1)}}}"""))
        assertEquals(2, s.size)
    }

    @Test fun aThingInsideItselfEnds() {
        val s = Stage()
        s.apply(msg("""{"all":1,"set":{${page("1")},"1":{"k":"g","x":0,"y":0,"w":1,"h":1,"kids":["1"]}}}"""))
        assertNotNull(s.top)
    }

    private fun img(src: String) = msg("""{"set":{${page("1")},"1":{"k":"img","x":0,"y":0,"w":9,"h":9,"src":"$src"}}}""")
    private fun here() = Pic().apply { bitmap = sun.misc.Unsafe::class.java.getDeclaredField("theUnsafe").run { isAccessible = true; (get(null) as sun.misc.Unsafe).allocateInstance(Bitmap::class.java) as Bitmap } }

    @Test fun theOldPictureStaysUntilTheNewOneIsHere() {
        val s = Stage()
        val a = img("/a").also { (it.set["1"] as ImgNode).pic = here() }
        s.apply(a)
        s.apply(img("/b").also { (it.set["1"] as ImgNode).pic = Pic() })
        val c = img("/c").also { (it.set["1"] as ImgNode).pic = Pic() }
        s.apply(c)
        // b never came, so it is still a.
        assertSame(a.set["1"], (s["1"] as ImgNode).was)
    }

    @Test fun strokesThatDidNotChangeAreKept() {
        fun ink(l: String) = msg("""{"set":{${page("1")},"1":{"k":"ink","x":0,"y":0,"w":9,"h":9,"l":[$l]}}}""")
        val s = Stage()
        s.apply(ink("""["#111111",2,0,0,5,5],["#111111",2,1,1,5,5]"""))
        val second = (s["1"] as InkNode).l[1]
        s.apply(ink("""["#111111",2,1,1,5,5],["#111111",2,2,2]"""))
        assertSame(second, (s["1"] as InkNode).l[0])
    }

    @Test fun aGroupReachesWhereverItsThingsGo() {
        val s = Stage()
        s.apply(msg("""{"all":1,"set":{${page("1")},"1":{"k":"g","x":100,"y":100,"w":100,"h":100,"kids":["2"]},
            "2":{"k":"g","x":0,"y":0,"w":10,"h":10,"kids":[],"t":{"t0":0,"t":[0,100],"f":[[0,0,1,1,0,1],[-300,50,2,2,0,1]]}}}}"""))
        val e = (s["1"] as GroupNode).ext
        assertEquals(-305f, e[0], 0.01f)
        assertEquals(100f, e[2], 0.01f)
    }

    // endregion
    // region time

    private val out = FloatArray(6)
    private fun p(x: Float) = floatArrayOf(x, 0f, 1f, 1f, 0f, 1f)

    @Test fun aTrackGoesEvenlyBetweenItsPlaces() {
        val t = Track(1000.0, doubleArrayOf(100.0, 200.0, 300.0, 400.0), arrayOf(p(0f), p(10f), p(10f), p(0f)), false)
        assertEquals(1100.0, t.at(0.0, out), 0.0)
        assertEquals(0f, out[0])
        assertEquals(1150.0, t.at(1150.0, out), 0.0)
        assertEquals(5f, out[0], 0.001f)
        // It stands still for a while: no frames until then.
        assertEquals(1300.0, t.at(1250.0, out), 0.0)
        assertEquals(10f, out[0])
        assertEquals(Double.POSITIVE_INFINITY, t.at(1400.0, out), 0.0)
        assertEquals(0f, out[0])
    }

    @Test fun aLoopStartsAgain() {
        val t = Track(1000.0, doubleArrayOf(0.0, 100.0), arrayOf(p(0f), p(10f)), true)
        t.at(1230.0, out)
        assertEquals(3f, out[0], 0.001f)
        t.at(500.0, out)
        assertEquals(0f, out[0])
        assertEquals(Double.POSITIVE_INFINITY, Track(0.0, doubleArrayOf(0.0), arrayOf(p(4f)), true).at(50.0, out), 0.0)
        assertArrayEquals(p(4f), out, 0f)
    }

    @Test fun theQuickestMessageTellsTheTime() {
        val c = Clocks()
        c.heard(10_000, 5_000.0, true)
        c.heard(11_000, 6_040.0, false)
        c.heard(12_000, 6_500.0, false)
        assertEquals(7_040.0, c.hub(12_000), 0.001)
        assertEquals(12_000L, c.local(7_040.0))
        // A stream that starts slowly changes nothing; a hub whose clock was set back does.
        c.heard(20_000, 14_000.0, true)
        assertEquals(15_040.0, c.hub(20_000), 0.001)
        c.heard(20_000, 1_000.0, true)
        assertEquals(1_000.0, c.hub(20_000), 0.001)
    }

    // endregion
    // region the remote

    private fun spot(id: Int, x: Int, y: Int, first: Boolean = false, last: Boolean = false, scroll: Int = NONE) = Spot(id, x.toFloat(), y.toFloat(), 100f, 50f, first, last, scroll)
    private fun remote(scroller: Scroller? = null) = Remote { if (it == 9) scroller else null }
    private fun Remote.take(page: String, vararg s: Spot, to: Int = NONE) = take(FocusNews(page, s.toList(), to), 0)

    @Test fun startsAtTheFirstOneOfEveryPage() {
        val r = remote()
        r.take("a", spot(1, 0, 0, last = true), spot(2, 0, 100), spot(3, 0, 200, first = true))
        assertEquals(3, r.on)
        r.take("b", spot(1, 0, 0, last = true), spot(2, 0, 100))
        assertEquals(2, r.on)
        // Only the one in the corner: nowhere, until an arrow asks for it.
        r.take("c", spot(1, 0, 0, last = true))
        assertEquals(NONE, r.on)
        assertTrue(r.arrow(1, 0, 0))
        assertEquals(1, r.on)
    }

    @Test fun startTakesTheFocusUntilSomeoneChose() {
        val r = remote()
        r.take("a", spot(1, 0, 0), spot(2, 0, 100))
        r.take("a", spot(1, 0, 0), spot(2, 0, 100, first = true))
        assertEquals(2, r.on)
        r.take("b", spot(1, 0, 0), spot(2, 0, 100))
        r.arrow(0, 1, 0)
        r.arrow(0, -1, 0)
        r.take("b", spot(1, 0, 0), spot(2, 0, 100, first = true))
        assertEquals(1, r.on)
        // Gone: back to where the page starts.
        r.take("b", spot(2, 0, 100, first = true), spot(3, 0, 200))
        assertEquals(2, r.on)
        r.take("b", spot(2, 0, 100, first = true), spot(3, 0, 200), to = 3)
        assertEquals(3, r.on)
    }

    @Test fun anArrowGoesToTheNearestThatWay() {
        val r = remote()
        r.take("a", spot(1, 0, 0), spot(2, 300, 0), spot(3, 120, 200), spot(4, 0, 60))
        // 3 is nearer across, but more than both heights down.
        r.arrow(1, 0, 0)
        assertEquals(2, r.on)
        assertFalse(r.arrow(1, 0, 0))
        r.arrow(-1, 0, 0)
        r.arrow(0, 1, 0)
        assertEquals(4, r.on)
    }

    @Test fun scrollsTheFocusIntoView() {
        val box = Scroller().apply { fit(300f, 200f, 1000f) }
        val r = remote(box)
        r.take("a", spot(1, 0, 310, scroll = 9), spot(2, 0, 480, scroll = 9), spot(3, 0, 1250, scroll = 9))
        assertEquals(0f, box.to)
        r.arrow(0, 1, 0)
        assertEquals(480f - 300 + 50 + 28 - 200, box.to)
        r.arrow(0, 1, 0)
        assertEquals(800f, box.to)
        r.arrow(0, -1, 0)
        assertEquals(480f - 300 - 14, box.to)
        // A search leaves less to scroll through.
        box.fit(300f, 200f, 250f)
        assertEquals(50f, box.to)
    }

    // endregion
}
