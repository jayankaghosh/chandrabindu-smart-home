package com.chandrabindu.home.data

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

class ShareOrderingTest {
    @Test
    fun `serial keeps relay signals in order`() = runTest {
        val run = Serial()
        val seen = mutableListOf<String>()
        // relay is slow, the offer behind it is fast: the offer must still go second
        val a = async { run { delay(30); seen += "relay" } }
        val b = async { run { seen += "ctl offer" } }
        awaitAll(a, b)
        assertEquals(listOf("relay", "ctl offer"), seen)
        // a failed step does not stop the queue
        val c = launch { runCatching { run { throw IllegalStateException("x") } } }
        val d = async { run { seen += "next" } }
        c.join()
        d.await()
        assertEquals("next", seen.last())
    }

    private data class Row(val id: String, override val outgoing: Boolean, override val active: Boolean, override val relayStarted: Boolean = false) : RelayRow

    @Test
    fun `relay switch resumes accepted files`() {
        val rows = listOf(
            Row("a", outgoing = false, active = true),
            Row("b", outgoing = false, active = true, relayStarted = true),
            Row("d", outgoing = false, active = false),
            Row("e", outgoing = true, active = true),
        )
        assertEquals(listOf("a"), relayResumes(rows).map { it.id })
    }

    @Test
    fun `close goes ctl close, then bye, then the connection`() = runTest {
        val seen = mutableListOf<String>()
        closeSequence(
            sendClose = { seen += "close"; delay(10) },
            bye = { delay(20); seen += "bye" },
            closePc = { seen += "pc" },
        )
        assertEquals(listOf("close", "bye", "pc"), seen)
        // a failing bye still closes the connection
        val seen2 = mutableListOf<String>()
        closeSequence(sendClose = {}, bye = { throw java.io.IOException("x") }, closePc = { seen2 += "pc" })
        assertEquals(listOf("pc"), seen2)
    }

    @Test
    fun `close grace`() {
        assertEquals(2000L, CLOSE_GRACE_MS)
    }
}
