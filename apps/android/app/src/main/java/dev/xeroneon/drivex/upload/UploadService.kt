package dev.xeroneon.drivex.upload

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import dev.xeroneon.drivex.MainActivity
import dev.xeroneon.drivex.R
import dev.xeroneon.drivex.domain.Format
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** Upload progress notifications (channel `drivex_uploads`, icon `ic_stat_drivex`). */
object UploadNotifications {
    const val CHANNEL_ID = "drivex_uploads"
    const val NOTIFICATION_ID = 4101

    fun ensureChannel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.upload_channel_name),
                NotificationManager.IMPORTANCE_LOW,
            )
            channel.description = context.getString(R.string.upload_channel_desc)
            channel.setShowBadge(false)
            nm.createNotificationChannel(channel)
        }
    }

    fun build(context: Context, tasks: List<UploadTask>): Notification {
        ensureChannel(context)
        val active = tasks.filter {
            it.status == TaskStatus.QUEUED || it.status == TaskStatus.UPLOADING || it.status == TaskStatus.PROCESSING
        }
        val total = active.sumOf { it.sizeBytes }
        val uploaded = active.sumOf { it.uploadedBytes }
        val percent = if (total > 0) ((uploaded * 100) / total).toInt().coerceIn(0, 100) else 0
        val title = when {
            active.size == 1 -> "Uploading ${active.first().name}"
            active.size > 1 -> "Uploading ${active.size} files"
            else -> "Uploads"
        }
        val text = if (total > 0) {
            "${Format.bytes(uploaded)} of ${Format.bytes(total)} · $percent%"
        } else {
            "Preparing upload…"
        }
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            context,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = Notification.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_drivex)
            .setContentTitle(title)
            .setContentText(text)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setContentIntent(pending)
        if (total > 0) builder.setProgress(100, percent, false) else builder.setProgress(0, 0, true)
        return builder.build()
    }
}

/** Foreground dataSync service that keeps resumable uploads alive + shows progress. */
class UploadService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var collectJob: Job? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val manager = (application as dev.xeroneon.drivex.DriveXApplication).uploads
        val initial = UploadNotifications.build(this, manager.tasks.value)
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                UploadNotifications.NOTIFICATION_ID,
                initial,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            )
        } else {
            startForeground(UploadNotifications.NOTIFICATION_ID, initial)
        }
        if (collectJob == null) {
            collectJob = scope.launch {
                manager.tasks.collect { tasks ->
                    val active = tasks.any {
                        it.status == TaskStatus.QUEUED || it.status == TaskStatus.UPLOADING || it.status == TaskStatus.PROCESSING
                    }
                    if (active) {
                        val notification = UploadNotifications.build(this@UploadService, tasks)
                        val nm = getSystemService(NotificationManager::class.java)
                        runCatching { nm?.notify(UploadNotifications.NOTIFICATION_ID, notification) }
                    } else {
                        stopForeground(STOP_FOREGROUND_REMOVE)
                        stopSelf()
                    }
                }
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        collectJob?.cancel()
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
