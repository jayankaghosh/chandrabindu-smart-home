package com.chandrabindu.home.data

import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DriveTest {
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

    @Test fun parsesAListResponse() {
        val l = DriveParse.list(JSONObject("""{"path":"joy","canWrite":true,"entries":[
            {"path":"joy/Trips","name":"Trips","parent":"joy","owner":"joy","kind":"folder","size":0,"mtime":1.7e12},
            {"path":"joy/a.mkv","name":"a.mkv","parent":"joy","owner":"joy","kind":"video","size":5000000000,"mtime":1700000000000}]}"""))
        assertEquals("joy", l.path)
        assertTrue(l.canWrite)
        assertEquals(listOf(DriveKind.FOLDER, DriveKind.VIDEO), l.entries.map { it.kind })
        assertEquals(5_000_000_000L, l.entries[1].size)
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
