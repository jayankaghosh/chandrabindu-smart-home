package com.chandrabindu.home.data

import org.json.JSONObject

/** A correct password on a house that requires an authenticator: finish at /api/auth/2fa with a code. */
data class TwoFactorStep(val challenge: String, val isSetup: Boolean, val secret: String?, val otpauthUrl: String?, val qr: String?) {
    companion object {
        fun of(o: JSONObject): TwoFactorStep? {
            val kind = o.optString("twoFactor").ifEmpty { return null }
            val challenge = o.optString("challenge").ifEmpty { return null }
            fun opt(k: String) = o.optString(k).ifEmpty { null }
            return TwoFactorStep(challenge, kind == "setup", opt("secret"), opt("otpauthUrl"), opt("qr"))
        }

        /** Shown once, right after an authenticator is set up. */
        fun backupCodes(o: JSONObject): List<String>? =
            o.optJSONArray("backupCodes")?.let { a -> (0 until a.length()).map { a.optString(it) } }?.takeIf { it.isNotEmpty() }
    }
}
