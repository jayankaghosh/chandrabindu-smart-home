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
import com.chandrabindu.home.data.SharePhase
import com.chandrabindu.home.data.ShareUiState
import com.chandrabindu.home.ui.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * Keeps Nearby Share transfers going with the app in the background (foreground service, type
 * dataSync). It only watches the session; the work runs there. Runs while connected, stops when the
 * pairing ends.
 */
class ShareService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var watcher: Job? = null
    private var lastStart = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Nearby Share", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        val share = App.repo.share
        // Foreground first, always: a service started this way must call it even when it then stops.
        val shown = runCatching {
            ServiceCompat.startForeground(this, ID, notification(share.state.value), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        }.isSuccess
        if (!shown) {
            share.serviceStopped()
            stopSelf()
            return START_NOT_STICKY
        }
        lastStart = startId
        if (watcher == null) {
            watcher = scope.launch {
                share.state.map { Triple(it.phase, it.inFlight, it.partner?.name) }.distinctUntilChanged().first { (phase, _, _) ->
                    // A POST_NOTIFICATIONS refusal just hides this; the service still runs.
                    if (phase == SharePhase.CONNECTED) runCatching { manager.notify(ID, notification(share.state.value)) }
                    phase != SharePhase.CONNECTED
                }
                watcher = null
                ServiceCompat.stopForeground(this@ShareService, ServiceCompat.STOP_FOREGROUND_REMOVE)
                stopSelf(lastStart) // a newer start (the next pairing) keeps it running
            }
        }
        return START_NOT_STICKY
    }

    /** Android 15 stops a dataSync service after about six hours. */
    override fun onTimeout(startId: Int, fgsType: Int) {
        App.repo.share.close()
        stopSelf()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun notification(s: ShareUiState): android.app.Notification {
        val n = s.inFlight
        val files = "$n file${if (n == 1) "" else "s"}"
        val text = when {
            n == 0 -> "Connected to ${s.partner?.name.orEmpty()}"
            s.role == "send" -> "Sending $files"
            else -> "Receiving $files"
        }
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_upload)
            .setContentTitle("Nearby Share")
            .setContentText(text)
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
    }

    private companion object {
        const val CHANNEL = "nearby-share"
        const val ID = 12
    }
}
