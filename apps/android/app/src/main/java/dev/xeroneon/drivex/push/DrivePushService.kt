package dev.xeroneon.drivex.push

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import dev.xeroneon.drivex.MainActivity
import dev.xeroneon.drivex.R
import dev.xeroneon.drivex.auth.AppPrefs
import dev.xeroneon.drivex.auth.TokenStore
import dev.xeroneon.drivex.data.ApiClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.unifiedpush.android.connector.PushService
import org.unifiedpush.android.connector.data.PushEndpoint
import org.unifiedpush.android.connector.data.PushMessage
import org.unifiedpush.android.connector.FailedReason

/**
 * UnifiedPush endpoint + message receiver. New endpoints are saved locally and
 * registered with the signed-in DriveX server; incoming messages become local
 * Android notifications (channel `drivex_notifications`).
 */
class DrivePushService : PushService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        DrivePushNotifications.ensureChannel(this)
    }

    override fun onNewEndpoint(endpoint: PushEndpoint, instance: String) {
        val url = endpoint.url
        AppPrefs(this).savePushEndpoint(url)
        scope.launch { registerWithServer(url) }
    }

    override fun onMessage(message: PushMessage, instance: String) {
        DrivePushNotifications.show(this, String(message.content, Charsets.UTF_8))
    }

    override fun onRegistrationFailed(reason: FailedReason, instance: String) {
        // No distributor / no network — the app retries registration on next launch.
    }

    override fun onUnregistered(instance: String) {
        val prefs = AppPrefs(this)
        val old = prefs.pushEndpoint()
        prefs.savePushEndpoint(null)
        if (old != null) scope.launch { unregisterWithServer(old) }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private suspend fun registerWithServer(endpoint: String) {
        val origin = AppPrefs(this).origin() ?: return
        val token = TokenStore(this).readToken() ?: return
        ApiClient().registerPush(origin, token, endpoint, "default")
    }

    private suspend fun unregisterWithServer(endpoint: String) {
        val origin = AppPrefs(this).origin() ?: return
        val token = TokenStore(this).readToken() ?: return
        ApiClient().unregisterPush(origin, token, endpoint)
    }
}

object DrivePushNotifications {
    private const val CHANNEL_ID = "drivex_notifications"
    private const val CHANNEL_NAME = "DriveX activity"

    fun ensureChannel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_DEFAULT,
            )
            channel.description = "Shares, comments and new versions in DriveX"
            nm.createNotificationChannel(channel)
        }
    }

    fun show(context: Context, raw: String) {
        ensureChannel(context)
        var title = "DriveX"
        var body = raw.trim()
        runCatching {
            val obj = Json { ignoreUnknownKeys = true; isLenient = true }
                .parseToJsonElement(raw).jsonObject
            title = obj["title"]?.jsonPrimitive?.content?.takeIf { it.isNotBlank() } ?: title
            body = obj["body"]?.jsonPrimitive?.content?.takeIf { it.isNotBlank() } ?: body
        }
        if (body.isBlank()) body = "You have a new notification"
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            context,
            1,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = Notification.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_drivex)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE)
            .setContentIntent(pending)
            .build()
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        runCatching { nm.notify((System.currentTimeMillis() and 0x7fffffff).toInt(), notification) }
    }
}
