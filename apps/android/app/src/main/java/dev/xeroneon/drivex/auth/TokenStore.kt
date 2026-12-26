package dev.xeroneon.drivex.auth

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Encrypted storage for the DriveX device bearer token (AES-256 master key in
 * the Android Keystore). The token is the only secret the app holds on-device.
 */
class TokenStore(context: Context) {
    private val appContext = context.applicationContext

    private val prefs: SharedPreferences by lazy {
        val masterKey = MasterKey.Builder(appContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            appContext,
            PREFS_NAME,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    fun readToken(): String? = runCatching {
        prefs.getString(KEY_TOKEN, null)?.takeIf { it.isNotBlank() }
    }.getOrNull()

    fun saveToken(token: String) {
        prefs.edit().putString(KEY_TOKEN, token).apply()
    }

    fun clear() {
        runCatching { prefs.edit().remove(KEY_TOKEN).apply() }
    }

    private companion object {
        const val PREFS_NAME = "drivex_secure"
        const val KEY_TOKEN = "session_token"
    }
}
