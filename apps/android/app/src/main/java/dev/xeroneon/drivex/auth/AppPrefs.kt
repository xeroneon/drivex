package dev.xeroneon.drivex.auth

import android.content.SharedPreferences
import android.content.Context

/**
 * Non-secret UI state: the verified server origin, last email typed, appearance
 * mode and the last signed-in session snapshot (used for offline start-up).
 * The bearer token itself lives in [TokenStore] (EncryptedSharedPreferences).
 */
class AppPrefs(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("drivex_prefs", Context.MODE_PRIVATE)

    fun origin(): String? = prefs.getString(KEY_ORIGIN, null)?.takeIf { it.isNotBlank() }

    fun saveOrigin(origin: String) {
        prefs.edit().putString(KEY_ORIGIN, origin).apply()
    }

    fun email(): String? = prefs.getString(KEY_EMAIL, null)?.takeIf { it.isNotBlank() }

    fun saveEmail(email: String) {
        prefs.edit().putString(KEY_EMAIL, email).apply()
    }

    fun themeMode(): String = prefs.getString(KEY_THEME, "system") ?: "system"

    fun saveThemeMode(mode: String) {
        prefs.edit().putString(KEY_THEME, mode).apply()
    }

    fun dynamicAccent(): Boolean = prefs.getBoolean(KEY_DYNAMIC_ACCENT, true)

    fun saveDynamicAccent(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_DYNAMIC_ACCENT, enabled).apply()
    }

    fun sessionJson(): String? = prefs.getString(KEY_SESSION, null)?.takeIf { it.isNotBlank() }

    fun saveSessionJson(json: String) {
        prefs.edit().putString(KEY_SESSION, json).apply()
    }

    fun clearSessionJson() {
        prefs.edit().remove(KEY_SESSION).apply()
    }

    fun askedNotifications(): Boolean = prefs.getBoolean(KEY_ASKED_NOTIFICATIONS, false)

    fun markAskedNotifications() {
        prefs.edit().putBoolean(KEY_ASKED_NOTIFICATIONS, true).apply()
    }

    /** UnifiedPush endpoint for this device (registered with the server after login). */
    fun pushEndpoint(): String? = prefs.getString(KEY_PUSH_ENDPOINT, null)?.takeIf { it.isNotBlank() }

    fun savePushEndpoint(endpoint: String?) {
        val editor = prefs.edit()
        if (endpoint.isNullOrBlank()) editor.remove(KEY_PUSH_ENDPOINT) else editor.putString(KEY_PUSH_ENDPOINT, endpoint)
        editor.apply()
    }

    fun cameraUploadEnabled(): Boolean = prefs.getBoolean(KEY_CAMERA_ENABLED, false)

    fun saveCameraUploadEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_CAMERA_ENABLED, enabled).apply()
    }

    fun cameraFolderId(): String? = prefs.getString(KEY_CAMERA_FOLDER, null)?.takeIf { it.isNotBlank() }

    fun saveCameraFolderId(folderId: String?) {
        val editor = prefs.edit()
        if (folderId.isNullOrBlank()) editor.remove(KEY_CAMERA_FOLDER) else editor.putString(KEY_CAMERA_FOLDER, folderId)
        editor.apply()
    }

    fun cameraLastMediaId(): Long = prefs.getLong(KEY_CAMERA_LAST_ID, 0L)

    fun saveCameraLastMediaId(id: Long) {
        prefs.edit().putLong(KEY_CAMERA_LAST_ID, id).apply()
    }

    private companion object {
        const val KEY_ORIGIN = "server_origin"
        const val KEY_EMAIL = "account_email"
        const val KEY_THEME = "theme_mode"
        const val KEY_DYNAMIC_ACCENT = "dynamic_accent"
        const val KEY_SESSION = "session_snapshot"
        const val KEY_ASKED_NOTIFICATIONS = "asked_notifications"
        const val KEY_PUSH_ENDPOINT = "push_endpoint"
        const val KEY_CAMERA_ENABLED = "camera_upload_enabled"
        const val KEY_CAMERA_FOLDER = "camera_upload_folder"
        const val KEY_CAMERA_LAST_ID = "camera_last_media_id"
    }
}
