package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TwoFactorTest {
    @Test fun aSessionIsNotAChallenge() {
        assertNull(TwoFactorStep.of(JSONObject("""{"ok":true,"token":"t","username":"a","role":"admin"}""")))
    }

    @Test fun setupAndVerifyChallengesAreRead() {
        val setup = TwoFactorStep.of(JSONObject("""{"username":"a","twoFactor":"setup","challenge":"c1","secret":"S","otpauthUrl":"otpauth://x","qr":"data:image/png;base64,AA=="}"""))!!
        assertTrue(setup.isSetup)
        assertEquals("S", setup.secret)
        val verify = TwoFactorStep.of(JSONObject("""{"twoFactor":"verify","challenge":"c2"}"""))!!
        assertEquals("c2", verify.challenge)
        assertEquals(false, verify.isSetup)
        assertNull(verify.secret)
    }

    @Test fun backupCodesComeWithTheSession() {
        assertEquals(listOf("ab12", "cd34"), TwoFactorStep.backupCodes(JSONObject("""{"token":"t","backupCodes":["ab12","cd34"]}""")))
        assertNull(TwoFactorStep.backupCodes(JSONObject("""{"token":"t"}""")))
    }
}
