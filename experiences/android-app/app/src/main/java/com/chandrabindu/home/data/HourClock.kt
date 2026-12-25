package com.chandrabindu.home.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** The time as this person chose to read it, on the TVs. Kept on the hub with their name and picture. */
object HourClock {
    var h24 by mutableStateOf(false)

    fun time(ms: Long): String = SimpleDateFormat(if (h24) "HH:mm" else "h:mm a", Locale.getDefault()).format(Date(ms))
}
