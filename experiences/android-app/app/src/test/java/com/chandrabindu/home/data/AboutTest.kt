package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AboutTest {
    @Test fun `reads what the hub says`() {
        val a = About.parse(JSONObject("""{"about":{"title":"A","year":1999,"directors":["Ann Lee","Bo Chen"],"description":"Long.","cast":[{"name":"Cy","character":"Neo","photo":"p.jpg"},{"name":"Di"}],"trivia":["Fact"]}}"""))!!
        assertEquals("1999  ·  Directed by Ann Lee, Bo Chen", a.madeLine)
        assertEquals(listOf(About.Person("Cy", "Neo", "p.jpg"), About.Person("Di", null, null)), a.cast)
        assertEquals(listOf("Fact"), a.trivia)
        assertFalse(a.bare)
        assertEquals(About.Part.entries, a.parts)
        assertEquals(listOf(About.Part.Trivia), a.copy(year = null, directors = emptyList(), description = "", cast = emptyList()).parts)
    }

    @Test fun `a video nobody described has none, and an empty answer is bare`() {
        assertNull(About.parse(JSONObject("""{"about":null}""")))
        assertTrue(About.parse(JSONObject("""{"about":{"title":"A","year":null,"directors":[],"description":"","cast":[],"trivia":[]}}"""))!!.bare)
    }
}
