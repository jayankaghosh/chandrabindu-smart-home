package com.chandrabindu.home

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.chandrabindu.home.ui.MainActivity

/**
 * "Watch for power cuts" (Settings, off by default): a foreground service with a quiet
 * persistent notification. It holds one reference on the repository's live stream, like an
 * open screen does, so the power cut / power back alerts arrive with the app closed. Started
 * and stopped by [App] from the setting and the session; nothing else runs here.
 */
class PowerWatchService : Service() {
    private var holding = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Foreground first, always: a service started this way must call it even when it then stops.
        val shown = runCatching {
            ServiceCompat.startForeground(
                this, NOTIFICATION_ID, notification(),
                if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
            )
        }.isSuccess
        val repo = App.repo
        // Android 12+ refuses a foreground start from the background (e.g. a sticky restart).
        if (!shown || !repo.powerWatch.value || repo.current.session == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!holding) {
            holding = true
            repo.acquire(TAG)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        if (holding) App.repo.release(TAG)
        holding = false
        super.onDestroy()
    }

    private fun notification() = NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_power)
        .setContentTitle("Watching mains power")
        .setContentText("You'll be told when the power goes out or comes back.")
        .setOngoing(true)
        .setSilent(true)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .setContentIntent(
            PendingIntent.getActivity(
                this, NOTIFICATION_ID, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            ),
        )
        .build()

    companion object {
        private const val TAG = "power-watch"
        private const val CHANNEL = "power-watch"
        private const val NOTIFICATION_ID = 10

        /** Starts or stops the watch to match [on]; a refused start (app in the background) is retried on the next call. */
        fun sync(context: Context, on: Boolean) {
            val intent = Intent(context, PowerWatchService::class.java)
            if (!on) {
                context.stopService(intent)
                return
            }
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, "Watching for power cuts", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shown while the app keeps watch on the mains"
                    setShowBadge(false)
                },
            )
            runCatching { ContextCompat.startForegroundService(context, intent) }
        }
    }
}
