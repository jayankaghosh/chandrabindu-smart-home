package com.chandrabindu.home.data

import com.chandrabindu.home.data.Confirmation.Block
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class ConfirmationsTest {
    @Test fun `the hub's blocks are read, and one this app doesn't know is left out`() {
        val c = Confirmation.parse(JSONObject("""{"confirmations":[{"id":"adult-18","title":"For adults only","accept":"I am 18 or older","deny":"Go back","blocks":[
            {"type":"image","src":"/confirmations/18.png","width":96,"align":"center","alt":"18+"},
            {"type":"image","src":"https://elsewhere/x.png","width":96},
            {"type":"video"},
            {"type":"text","size":"normal","align":"left","bullet":"1.","runs":[{"text":"Has "},{"text":"gore","bold":true,"color":"#f00"}]}]}]}""")).single()
        assertEquals("I am 18 or older" to "Go back", c.accept to c.deny)
        assertEquals(
            listOf(
                Block.Picture("/confirmations/18.png", 96, true, "18+"),
                Block.Words("normal", false, "1.", listOf(Confirmation.Run("Has ", false, false, false, null), Confirmation.Run("gore", true, false, false, "#f00"))),
            ),
            c.blocks,
        )
    }

    @Test fun `nothing to ask is an empty list`() {
        assertEquals(emptyList<Confirmation>(), Confirmation.parse(JSONObject("{}")))
        assertEquals(emptyList<Confirmation>(), Confirmation.parse(JSONObject("""{"confirmations":[]}""")))
    }
}
