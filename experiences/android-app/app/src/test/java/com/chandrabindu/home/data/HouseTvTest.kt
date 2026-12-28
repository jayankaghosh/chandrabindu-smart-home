package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class HouseTvTest {
    @Test fun aTvWithoutARoomStillLists() {
        val d = JSONObject("""{"tvs":[
            {"id":"192.168.1.5","name":"Bedroom TV","model":"Fire TV","kind":"vega-tv","roomId":"r2","room":"Bedroom"},
            {"id":"192.168.1.6","name":"Fire TV","model":"Fire TV","kind":"vega-tv","roomId":null,"room":""}]}""")
        assertEquals(
            listOf(HouseTv("192.168.1.5", "Bedroom TV", "Fire TV", "r2"), HouseTv("192.168.1.6", "Fire TV", "Fire TV", null)),
            HouseTv.list(d),
        )
        assertEquals(emptyList<HouseTv>(), HouseTv.list(JSONObject("{}")))
    }
}
