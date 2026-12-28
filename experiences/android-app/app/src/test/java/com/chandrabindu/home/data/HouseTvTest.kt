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

    @Test fun theCheckOfItsSet() {
        val d = JSONObject("""{"id":"a","name":"TV","model":"","roomId":null,"set":{"state":"unsupported","name":"LG","note":"No."}}""")
        assertEquals(HouseTv("a", "TV", "", null, "unsupported", "LG", "No."), HouseTv.from(d))
        assertEquals(HouseTv("a", "TV", "", null, "unchecked", null, "Check it."), HouseTv.from(d.put("set", JSONObject("""{"state":"unchecked","name":null,"note":"Check it."}"""))))
        assertEquals(
            listOf(SetChoice("1.2.3.4", "LG", "Not supported", false)),
            SetChoice.list(JSONObject("""{"choices":[{"id":"1.2.3.4","name":"LG","detail":"Not supported","works":false}]}""")),
        )
    }
}
