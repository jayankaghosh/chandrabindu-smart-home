package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShareProtocolTest {
    @Test
    fun `ctl round trip`() {
        val all = listOf(
            Ctl.Offer("Abc123Def456", "photo.jpg", 150000, "image/jpeg"),
            Ctl.Accept("Abc123Def456"),
            Ctl.Done("Abc123Def456"),
            Ctl.Received("Abc123Def456"),
            Ctl.Cancel("Abc123Def456"),
            Ctl.Close,
        )
        for (m in all) assertEquals(m, parseCtl(encodeCtl(m)))
        assertNull(parseCtl("{"))
        assertNull(parseCtl("""{"t":"nope"}"""))
        assertNull(parseCtl("""{"t":"offer","id":"a"}"""))
        assertNull(parseCtl("""{"t":"close","pad":"${"x".repeat(5000)}"}"""))
    }

    @Test
    fun `unknown fields are ignored`() {
        assertEquals(Ctl.Accept("Abc123Def456"), parseCtl("""{"t":"accept","id":"Abc123Def456","extra":42}"""))
    }

    @Test
    fun chunking() {
        assertEquals(listOf(0L until 65536L, 65536L until 131072L, 131072L until 150000L), sliceRanges(150000, 65536))
        assertEquals(emptyList<LongRange>(), sliceRanges(0, 65536))
    }

    @Test
    fun `partial file is discarded`() {
        val short = Incoming(10)
        assertTrue(short.add(6))
        assertFalse(short.complete())
        assertFalse(short.add(5))
        val exact = Incoming(10)
        assertTrue(exact.add(10))
        assertTrue(exact.complete())
    }

    @Test
    fun `file names`() {
        assertEquals("_a_b_c.txt", cleanFileName("../a/b:c.txt", emptySet()))
        assertEquals("env", cleanFileName(".env", emptySet()))
        assertEquals("file", cleanFileName("", emptySet()))
        assertEquals("a (2).jpg", cleanFileName("a.jpg", setOf("a.jpg")))
        val long = cleanFileName("x".repeat(296) + ".mp4", emptySet())
        assertEquals(200, long.length)
        assertTrue(long.endsWith(".mp4"))
        assertEquals("a (3).jpg", cleanFileName("a.jpg", setOf("a.jpg", "a (2).jpg")))
        // A 300-character "extension" is not one (same as the web and iPhone).
        assertEquals(200, cleanFileName("a." + "y".repeat(300), emptySet()).length)
    }

    @Test
    fun copy() {
        assertEquals("Ria (guest) is receiving from someone else", pendingCopy("Ria (guest)", "busy"))
        assertEquals("Ria (guest) declined", pendingCopy("Ria (guest)", "declined"))
        assertEquals("Ria (guest) didn't answer", pendingCopy("Ria (guest)", "timeout"))
    }

    @Test
    fun `back pressure`() {
        assertFalse(shouldPause(4194304))
        assertTrue(shouldPause(4194305))
    }

    @Test
    fun speed() {
        var now = 0L
        val s = Speed { now }
        s.add(1_000_000)
        now = 1000
        s.add(1_000_000)
        assertEquals(1_000_000L, s.perSecond())
        now = 3500
        assertEquals(0L, s.perSecond())
    }

    @Test
    fun `file ids`() {
        val id = newFileId()
        assertTrue(Regex("[A-Za-z0-9]{12}").matches(id))
    }
}
