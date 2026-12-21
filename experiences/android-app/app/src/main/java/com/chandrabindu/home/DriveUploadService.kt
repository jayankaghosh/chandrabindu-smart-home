package com.chandrabindu.home

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.chandrabindu.home.data.DriveUploads
import com.chandrabindu.home.data.UploadStatus
import com.chandrabindu.home.data.UploadTray
import com.chandrabindu.home.ui.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Keeps Home Drive uploads going with the app in the background (foreground service, type
 * dataSync) and shows their progress. It only watches [DriveUploads]; the work runs there.
 * Stops itself when the queue is idle.
 */
class DriveUploadService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var watcher: Job? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Drive uploads", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        // Foreground first, always: a service started this way must call it even when it then stops.
        val shown = runCatching {
            ServiceCompat.startForeground(this, ID, notification(null, 0), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        }.isSuccess
        if (!shown) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (watcher == null) {
            watcher = scope.launch {
                while (true) {
                    val items = DriveUploads.items.value
                    if (!UploadTray.busy(items)) break
                    val live = items.filter { it.status == UploadStatus.QUEUED || it.status == UploadStatus.UPLOADING }
                    val pct = ((UploadTray.overall(items) ?: 0f) * 100).toInt()
                    // A POST_NOTIFICATIONS refusal just hides this; the service still runs.
                    runCatching { manager.notify(ID, notification(live, pct)) }
                    delay(700)
                }
                ServiceCompat.stopForeground(this@DriveUploadService, ServiceCompat.STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    /** Android 15 stops a dataSync service after about six hours. */
    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelf()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun notification(live: List<com.chandrabindu.home.data.UploadItem>?, pct: Int) = NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_upload)
        .setContentTitle(if (live == null) "Uploading to Drive" else "Uploading ${live.size} file${if (live.size == 1) "" else "s"}")
        .setContentText(live?.firstOrNull()?.name)
        .setProgress(100, pct, live == null)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setCategory(NotificationCompat.CATEGORY_PROGRESS)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .setContentIntent(
            PendingIntent.getActivity(
                this, ID, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            ),
        )
        .build()

    private companion object {
        const val CHANNEL = "drive-uploads"
        const val ID = 11
    }
}
