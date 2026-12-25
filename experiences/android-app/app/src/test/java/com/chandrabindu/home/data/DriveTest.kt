package com.chandrabindu.home.data

import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import java.io.ByteArrayInputStream
import java.io.IOException
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DriveTest {
    @Test fun aPathsFoldersStartWhereItsScopeDoes() {
        assertEquals(listOf("Trip" to "Drive/Joy/Trip", "Day 1" to "Drive/Joy/Trip/Day 1"), DriveRules.crumbs("Drive/Joy/Trip/Day 1", "mine"))
        assertEquals(listOf("indu" to "Drive/indu", "Trip" to "Drive/indu/Trip"), DriveRules.crumbs("Drive/indu/Trip", "others"))
        assertEquals(listOf("Lost" to "Theatre/Lost"), DriveRules.crumbs("Theatre/Lost", "theatre"))
        for ((path, scope) in listOf("" to "mine", "Drive/Joy" to "mine", "" to "others", "Theatre" to "theatre")) assertEquals(emptyList<Pair<String, String>>(), DriveRules.crumbs(path, scope))
    }

    @Test fun kindFollowsTheHubTable() {
        assertEquals(DriveKind.VIDEO, kindOf("a.MKV", false))
        assertEquals(DriveKind.FOLDER, kindOf("a.mkv", true))
        assertEquals(DriveKind.IMAGE, kindOf("p.HEIC", false))
        assertEquals(DriveKind.OTHER, kindOf("noext", false))
        assertEquals(DriveKind.TEXT, kindOf("notes.md", false))
    }

    @Test fun planSlicesTheRestOfTheFile() {
        assertEquals(listOf(32L..63L, 64L..69L), DriveApi.plan(size = 70, chunk = 32, from = 32))
        assertEquals(listOf(0L..31L, 32L..63L, 64L..69L), DriveApi.plan(70, 32))
        assertTrue(DriveApi.plan(70, 32, 70).isEmpty())
    }

    @Test fun aLongListComesInParts() = runBlocking {
        val all = (0 until 2500).map { DriveEntry("Films/$it.mkv", "$it.mkv", "Films", "house", DriveKind.VIDEO, 1, 1) }
        val asked = mutableListOf<Int>()
        // One more file turns up after the first part, so the last of it comes again.
        val got = allParts { at -> asked += at; all.drop((at - 1).coerceAtLeast(0)).take(1000) to 2501 }
        assertEquals(all, got)
        assertEquals(listOf(0, 1000, 2000), asked)
        // An older hub gives no total, and the same first part whatever is asked.
        assertEquals(1000, allParts { all.take(1000) to 0 }.size)
    }

    @Test fun parsesAListResponse() {
        val l = DriveParse.list(JSONObject("""{"path":"joy","canWrite":true,"entries":[
            {"path":"joy/Trips","name":"Trips","parent":"joy","owner":"joy","kind":"folder","size":0,"mtime":1.7e12},
            {"path":"joy/a.mkv","name":"a.mkv","parent":"joy","owner":"joy","kind":"video","size":5000000000,"mtime":1700000000000}]}"""))
        assertEquals("joy", l.path)
        assertTrue(l.canWrite)
        assertEquals(listOf(DriveKind.FOLDER, DriveKind.VIDEO), l.entries.map { it.kind })
        assertEquals(5_000_000_000L, l.entries[1].size)
    }

    @Test fun parsesSharedFields() {
        val l = DriveParse.entries(JSONObject("""{"entries":[
            {"path":"joy/a","name":"a","kind":"image","shared":true,"sharedVia":"joy/Trip"},
            {"path":"joy/b","name":"b","kind":"image","shared":true},
            {"path":"joy/c","name":"c","kind":"image"}]}"""))
        assertEquals(listOf(true, true, false), l.map { it.shared })
        assertEquals(listOf("joy/Trip", null, null), l.map { it.sharedVia })
    }

    @Test fun noLanAddressMeansLanOnly() {
        val api = DriveApi(OkHttpClient(), { null }, { null })
        assertEquals(null, api.fileUrl("a.mkv"))
        val e = runCatching { runBlocking { api.status() } }.exceptionOrNull() as DriveException
        assertTrue(e.lanOnly)
    }

    @Test fun fileUrlEncodesThePath() {
        val api = DriveApi(OkHttpClient(), { "http://192.168.68.68" }, { null })
        assertEquals("http://192.168.68.68/api/drive/file?path=joy%2Fa%20b.mkv&download=1", api.fileUrl("joy/a b.mkv", true))
    }
}

class DriveUploadTest {
    private val json = "application/json".toMediaType()

    /** A fake hub: each request is answered by [answer], and recorded as "METHOD path?query". */
    private fun api(log: MutableList<String>, answer: (String) -> Pair<Int, String>): DriveApi {
        val http = OkHttpClient.Builder().addInterceptor { chain ->
            val r = chain.request()
            val key = "${r.method} ${r.url.encodedPath}" + (r.url.encodedQuery?.let { "?$it" } ?: "")
            log += key
            val (code, body) = answer(key)
            Response.Builder().request(r).protocol(Protocol.HTTP_1_1).code(code).message("x").body(body.toResponseBody(json)).build()
        }.build()
        return DriveApi(http, { "http://hub.test" }, { "t" })
    }

    @Test fun setSharedPutsPathAndFlag() {
        val log = mutableListOf<String>()
        var sent = ""
        val http = OkHttpClient.Builder().addInterceptor { chain ->
            val r = chain.request()
            log += "${r.method} ${r.url.encodedPath} ${r.header("Authorization")}"
            val b = okio.Buffer(); r.body?.writeTo(b); sent = b.readUtf8()
            Response.Builder().request(r).protocol(Protocol.HTTP_1_1).code(200).message("x").body("""{"path":"joy/a","shared":true}""".toResponseBody(json)).build()
        }.build()
        runBlocking { DriveApi(http, { "http://hub.test" }, { "t" }).setShared("joy/a", true) }
        assertEquals(listOf("PUT /api/drive/share Bearer t"), log)
        assertEquals(JSONObject().put("path", "joy/a").put("shared", true).toString(), sent)
    }

    @Test fun setSharedMapsAnInheritedRefusal() {
        val e = runCatching { runBlocking { api(mutableListOf()) { 409 to """{"error":"Shared by folder Trip"}""" }.setShared("joy/Trip/a", false) } }.exceptionOrNull() as DriveException
        assertEquals(409, e.status)
        assertEquals("Shared by folder Trip", e.message)
    }

    @Test fun eachUploadRequestWaitsForTheLanAddress() {
        // The address is blanked after every request (a re-check), and the wait brings it back.
        var base: String? = "http://hub.test"
        var waits = 0
        val log = mutableListOf<String>()
        val http = OkHttpClient.Builder().addInterceptor { chain ->
            val r = chain.request()
            log += "${r.method} ${r.url.encodedPath}"
            base = null
            val body = if (r.method == "POST") start else if (log.size == 2) """{"offset":10}""" else """{"done":true}"""
            Response.Builder().request(r).protocol(Protocol.HTTP_1_1).code(200).message("x").body(body.toResponseBody(json)).build()
        }.build()
        val api = DriveApi(http, { base }, { "t" }, { waits++; base = "http://hub.test" })
        runBlocking { api.uploadSlices("a.bin", 20, "joy", { ByteArrayInputStream(ByteArray(20)) }, {}, pause = {}) }
        assertEquals(3, log.size)
        assertEquals(3, waits)
    }

    @Test fun noLanAddressAfterTheWaitIsALocalLanOnly() {
        val e = runCatching {
            runBlocking { DriveApi(OkHttpClient(), { null }, { "t" }, {}).uploadSlices("a.bin", 1, "joy", { ByteArrayInputStream(ByteArray(1)) }, {}, pause = {}) }
        }.exceptionOrNull() as DriveException
        assertTrue(e.lanOnly && e.local && !e.refused)
    }

    @Test fun aRevokedFileGrantBecomesAnIOException() {
        val slice = DriveApi.Slice({ throw SecurityException("grant gone") }, 0, 1) {}
        val e = runCatching { slice.writeTo(Buffer()) }.exceptionOrNull()
        assertTrue(e is IOException && e.cause is SecurityException)
    }

    @Test fun readUpToStopsAtTheLimitOrTheEnd() {
        assertEquals(5, ByteArrayInputStream(ByteArray(20_000)).readUpTo(5).size)
        assertEquals(10_000, ByteArrayInputStream(ByteArray(20_000)).readUpTo(10_000).size)
        assertEquals(3, ByteArrayInputStream(ByteArray(3)).readUpTo(10).size)
    }

    private val start = """{"uploadId":"u1","chunkSize":10,"offset":0}"""
    private fun send(api: DriveApi) = runBlocking { api.uploadSlices("a.bin", 20, "joy", { ByteArrayInputStream(ByteArray(20)) }, {}, pause = {}) }

    @Test fun a409ResumesFromTheHubsOffset() {
        val log = mutableListOf<String>()
        var puts = 0
        send(api(log) { k ->
            when {
                k == "POST /api/drive/upload" -> 200 to start
                k == "PUT /api/drive/upload/u1?offset=0" && puts++ == 0 -> 409 to """{"error":"busy","offset":0}"""
                k == "GET /api/drive/upload/u1" -> 200 to """{"offset":10}"""
                k == "PUT /api/drive/upload/u1?offset=0" -> 200 to """{"offset":10,"done":false}"""
                k == "PUT /api/drive/upload/u1?offset=10" -> 200 to """{"done":true}"""
                else -> 500 to "{}"
            }
        })
        assertEquals(listOf("POST /api/drive/upload", "PUT /api/drive/upload/u1?offset=0", "GET /api/drive/upload/u1", "PUT /api/drive/upload/u1?offset=10"), log)
    }

    @Test fun aForbiddenChunkIsNotRetried() {
        val log = mutableListOf<String>()
        val e = runCatching {
            send(api(log) { k -> if (k.startsWith("POST")) 200 to start else 403 to """{"error":"You can't change that"}""" })
        }.exceptionOrNull() as DriveException
        assertEquals(403, e.status)
        assertEquals(2, log.size)
    }

    @Test fun a404OnTheStatusReadAfterAFailureIsUnconfirmed() {
        val log = mutableListOf<String>()
        val e = runCatching {
            send(api(log) { k ->
                when {
                    k.startsWith("POST") -> 200 to start
                    k.startsWith("PUT") -> 503 to """{"error":"down"}"""
                    else -> 404 to """{"error":"Unknown upload"}"""
                }
            })
        }.exceptionOrNull() as DriveException
        assertEquals(DRIVE_UNCONFIRMED, e.message)
    }

    @Test fun lanOnlyComesFromTheErrorCodeEvenWithoutAUrl() {
        val e = runCatching { runBlocking { api(mutableListOf()) { 403 to """{"error":"lanOnly","lanUrl":null}""" }.status() } }.exceptionOrNull() as DriveException
        assertTrue(e.lanOnly)
    }

    @Test fun aLeadingDotIsNotAnExtension() = assertEquals(DriveKind.OTHER, kindOf(".mkv", false))
}
