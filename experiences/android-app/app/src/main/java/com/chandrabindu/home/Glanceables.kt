package com.chandrabindu.home

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.chandrabindu.home.data.Alert
import com.chandrabindu.home.data.AppShortcuts
import com.chandrabindu.home.data.LaunchAction
import com.chandrabindu.home.data.Quality
import com.chandrabindu.home.ui.MainActivity
import java.text.DateFormat
import java.util.Date

/** Launcher long-press shortcuts (pinnable). */
object ShortcutPublisher {
    fun publish(context: Context, entries: List<AppShortcuts.Entry>) {
        if (entries.isEmpty()) return ShortcutManagerCompat.removeAllDynamicShortcuts(context)
        val infos = entries.mapIndexed { rank, e ->
            val intent = Intent(context, MainActivity::class.java)
                .setAction(if (e.routineId != null) LaunchAction.RUN_ROUTINE else LaunchAction.ALL_OFF)
            e.routineId?.let { intent.putExtra(LaunchAction.EXTRA_ROUTINE, it) }
            ShortcutInfoCompat.Builder(context, e.id)
                .setShortLabel(e.label)
                .setLongLabel(if (e.routineId != null) "Run ${e.label}" else "Turn everything off")
                .setIcon(IconCompat.createWithResource(context, if (e.routineId != null) R.drawable.ic_shortcut_routine else R.drawable.ic_shortcut_power))
                .setIntent(intent)
                .setRank(rank)
                .build()
        }
        ShortcutManagerCompat.setDynamicShortcuts(context, infos)
    }
}

/** Posts what [com.chandrabindu.home.data.AlertDecider] decides; tapping opens the app. */
class AlertNotifier(private val context: Context) {
    private val nm = NotificationManagerCompat.from(context)

    init {
        if (Build.VERSION.SDK_INT >= 26) {
            val m = context.getSystemService(NotificationManager::class.java)
            m.createNotificationChannel(NotificationChannel(CH_PROTECTED, "Protected switches", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "A switch that should stay on went off"
            })
            m.createNotificationChannel(NotificationChannel(CH_LOCK, "App lock", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Loop protection locked the app"
            })
            m.createNotificationChannel(NotificationChannel(CH_POWER, "Power cuts", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "The mains went out, or came back"
            })
            m.createNotificationChannel(NotificationChannel(CH_VOLTAGE, "Voltage problems", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "The mains voltage went too low, too high, or dipped suddenly"
            })
        }
    }

    fun handle(alerts: List<Alert>) {
        for (a in alerts) when (a) {
            is Alert.ProtectedOff -> post(
                ID_PROTECTED, CH_PROTECTED, R.drawable.ic_power,
                if (a.names.size == 1) "${a.names[0]} is off" else "${a.names.size} protected switches are off",
                "${a.names.joinToString(", ")} should stay on.",
            )
            Alert.ProtectedClear -> nm.cancel(ID_PROTECTED)
            Alert.Locked -> post(
                ID_LOCK, CH_LOCK, R.drawable.ic_lock, "The app is locked",
                "A switch kept flipping, so loop protection stopped all control. An admin can unlock it in the app.",
            )
            Alert.LockedClear -> nm.cancel(ID_LOCK)
            // One slot: "Power is back" replaces the cut it ends.
            is Alert.PowerCut -> post(
                ID_POWER, CH_POWER, R.drawable.ic_power, "Power cut",
                "The mains is out at ${a.house}${a.since?.let { " since " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(it)) } ?: ""}. The house is running on the inverter.",
            )
            is Alert.PowerBack -> post(ID_POWER, CH_POWER, R.drawable.ic_power, "Power is back", "The grid supply is back at ${a.house}. The house is off the inverter.")
            is Alert.Voltage -> post(
                ID_VOLTAGE, CH_VOLTAGE, R.drawable.ic_power, "${Quality.bannerLabel(a.problem.type)}: ${a.problem.voltage} V",
                "The mains voltage at ${a.house} is out of range. Nothing was switched off.",
            )
            Alert.VoltageClear -> nm.cancel(ID_VOLTAGE)
        }
    }

    private fun post(id: Int, channel: String, icon: Int, title: String, text: String) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        val open = PendingIntent.getActivity(
            context, id, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val n = NotificationCompat.Builder(context, channel)
            .setSmallIcon(icon)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        nm.notify(id, n)
    }

    private companion object {
        const val CH_PROTECTED = "protected"
        const val CH_LOCK = "lock"
        const val ID_PROTECTED = 1
        const val ID_LOCK = 2
        const val CH_POWER = "power"
        const val ID_POWER = 3
        const val CH_VOLTAGE = "voltage"
        const val ID_VOLTAGE = 4
    }
}
