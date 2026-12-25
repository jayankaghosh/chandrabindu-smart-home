package com.chandrabindu.home.ui.sleek

import com.chandrabindu.home.data.HourClock
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.TvLights
import com.chandrabindu.home.data.TvRoomPref
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class ScreensaverConfig(val idleSec: Int = 120, val imageSec: Int = 12, val images: List<String> = emptyList()) {
    /** A TV's own times win over the house's. */
    fun with(idle: Int?, photo: Int?) = copy(idleSec = idle ?: idleSec, imageSec = photo ?: imageSec)

    companion object {
        fun parse(o: JSONObject) = ScreensaverConfig(
            o.optInt("idleSec", 120), o.optInt("imageSec", 12),
            o.optJSONArray("images")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty(),
        )
    }
}

/** Every touch in the activity lands here (MainActivity.onUserInteraction), like the web's idle listeners. */
object Idle {
    val lastTouch = MutableStateFlow(System.currentTimeMillis())
    /** The overlay is up: the key that wakes it must not also reach the screen behind. */
    @Volatile var showing = false
    fun touched() { lastTouch.value = System.currentTimeMillis() }
}

/** Per-device switch, like the web's localStorage["sleek-screensaver-on"]. */
object ScreensaverPref {
    private const val KEY = "sleek-screensaver-on"
    val on = MutableStateFlow<Boolean?>(null)
    /** Seconds picked on this TV; null follows the house. */
    val idle = MutableStateFlow<Int?>(null)
    val photo = MutableStateFlow<Int?>(null)
    private const val IDLE = "sleek-screensaver-idle"
    private const val PHOTO = "sleek-screensaver-photo"
    fun load(context: Context): Boolean {
        val prefs = context.getSharedPreferences("ui", Context.MODE_PRIVATE)
        idle.value = prefs.getInt(IDLE, 0).takeIf { it > 0 }
        photo.value = prefs.getInt(PHOTO, 0).takeIf { it > 0 }
        return on.value ?: prefs.getBoolean(KEY, com.chandrabindu.home.data.Tv.isTv(context)).also { on.value = it }
    }
    fun setIdle(context: Context, sec: Int) = save(context, IDLE, idle, sec)
    fun setPhoto(context: Context, sec: Int) = save(context, PHOTO, photo, sec)
    private fun save(context: Context, key: String, flow: MutableStateFlow<Int?>, sec: Int) {
        context.getSharedPreferences("ui", Context.MODE_PRIVATE).edit().putInt(key, sec).apply()
        flow.value = sec
    }
    fun set(context: Context, v: Boolean) {
        context.getSharedPreferences("ui", Context.MODE_PRIVATE).edit().putBoolean(KEY, v).apply()
        on.value = v
    }
}

suspend fun HomeRepository.screensaverConfig(): ScreensaverConfig? =
    runCatching { ScreensaverConfig.parse(client.get("/api/screensaver")) }.getOrNull()

private suspend fun HomeRepository.screensaverImage(id: String): ImageBitmap? = runCatching {
    val (bytes, _) = client.download("/api/screensaver/images/$id")
    withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }
}.getOrNull()

/** Watches for idleness and shows the clock and photos (SleekScreensaver.tsx). */
@Composable
fun ScreensaverHost(repo: HomeRepository, s: HomeState) {
    val context = LocalContext.current
    val view = LocalView.current
    remember { ScreensaverPref.load(context) }
    val pref by ScreensaverPref.on.collectAsState()
    val idle by ScreensaverPref.idle.collectAsState()
    val photo by ScreensaverPref.photo.collectAsState()
    val enabled = pref == true
    var config by remember { mutableStateOf(ScreensaverConfig()) }
    var active by remember { mutableStateOf(false) }
    val lastTouch by Idle.lastTouch.collectAsState()

    DisposableEffect(enabled) {
        view.keepScreenOn = enabled
        onDispose { view.keepScreenOn = false }
    }
    LaunchedEffect(lastTouch) { active = false }
    LaunchedEffect(enabled, s.session?.token) {
        if (!enabled) { active = false; return@LaunchedEffect }
        var sinceLoad = 300
        while (true) {
            if (sinceLoad >= 300) { sinceLoad = 0; repo.screensaverConfig()?.let { config = it } } // picks up new photos
            delay(1_000)
            sinceLoad++
            if (!active && System.currentTimeMillis() - Idle.lastTouch.value >= maxOf(10, ScreensaverPref.idle.value ?: config.idleSec) * 1_000L) active = true
        }
    }
    SideEffect { Idle.showing = enabled && active }
    AnimatedVisibility(enabled && active, enter = fadeIn(tween(800)), exit = fadeOut(tween(500))) {
        ScreensaverOverlay(repo, s, config.with(idle, photo))
    }
}

@Composable
private fun ScreensaverOverlay(repo: HomeRepository, s: HomeState, config: ScreensaverConfig) {
    val cache = remember { mutableStateMapOf<String, ImageBitmap>() }
    var index by remember { mutableIntStateOf(0) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { now = System.currentTimeMillis(); delay(1_000) } }
    LaunchedEffect(config.images, config.imageSec) {
        val ids = config.images
        if (ids.isEmpty()) return@LaunchedEffect
        while (true) {
            val id = ids[index % ids.size]
            if (id !in cache) repo.screensaverImage(id)?.let { cache[id] = it }
            delay(maxOf(2, config.imageSec) * 1_000L)
            if (ids.size > 1) index = (index + 1) % ids.size
        }
    }
    DarkSystemBars(hide = true)
    // The back gesture wakes it, like a touch, instead of leaving the screen underneath.
    androidx.activity.compose.BackHandler { Idle.touched() }
    // Swallows the touch that wakes it, so nothing underneath is pressed by accident.
    Box(Modifier.fillMaxSize().background(Color.Black).pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } } }) {
        val id = config.images.getOrNull(index % maxOf(1, config.images.size))
        Crossfade(id?.let { cache[it] }, animationSpec = tween(1_200), label = "photo") { img ->
            if (img != null) Image(img, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        }
        Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.7f)))))
        Column(Modifier.align(Alignment.BottomEnd).padding(32.dp), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(if (isTv()) HourClock.time(now) else DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(now)), color = Color.White, fontSize = 72.sp, fontWeight = FontWeight.Bold)
            Text(SimpleDateFormat("EEEE, MMMM d", Locale.getDefault()).format(Date(now)), color = Color.White.copy(alpha = 0.8f), fontSize = 20.sp, fontWeight = FontWeight.Medium)
            val devices = s.rooms.sumOf { it.devices.size }
            val on = s.rooms.sumOf { r -> r.devices.sumOf { d -> d.functions.count { Controls.countsAsOn(it, s.value(d.id, it.code)) } } }
            Text(
                "${plural(s.rooms.size, "room")} · ${plural(devices, "device")} · $on on", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Medium,
                modifier = Modifier.padding(top = 10.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.35f)).padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }
    }
}

private fun plural(n: Int, noun: String) = "$n $noun${if (n == 1) "" else "s"}"

/** Downscales to at most 1920 px on the long side and re-encodes as JPEG, like the web (avoids the proxy's 413). */
fun downscaleJpeg(context: Context, uri: Uri, max: Int = 1920): ByteArray? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0) return null
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= max) sample *= 2
    val decoded = context.contentResolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: return null
    val scale = minOf(1f, max.toFloat() / maxOf(decoded.width, decoded.height))
    val bmp = if (scale < 1f) Bitmap.createScaledBitmap(decoded, (decoded.width * scale).toInt(), (decoded.height * scale).toInt(), true) else decoded
    return ByteArrayOutputStream().also { bmp.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
}

/** Home "Screensaver" section: the per-device switch, plus timing and photos for admins. */
@Composable
fun SleekScreensaverScreen(repo: HomeRepository, s: HomeState) {
    val context = LocalContext.current
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    remember { ScreensaverPref.load(context) }
    val on by ScreensaverPref.on.collectAsState()
    var config by remember { mutableStateOf<ScreensaverConfig?>(null) }
    var idle by remember { mutableStateOf("") }
    var perImage by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    var deleting by remember { mutableStateOf<String?>(null) }
    val thumbs = remember { mutableStateMapOf<String, ImageBitmap>() }

    suspend fun reload() {
        repo.screensaverConfig()?.let { c ->
            config = c
            if (idle.isEmpty()) idle = c.idleSec.toString()
            if (perImage.isEmpty()) perImage = c.imageSec.toString()
            for (id in c.images) if (id !in thumbs) repo.screensaverImage(id)?.let { thumbs[id] = it }
        }
    }
    LaunchedEffect(Unit) { reload() }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(20)) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            var failed = 0
            for (uri in uris) {
                val bytes = withContext(Dispatchers.IO) { runCatching { downscaleJpeg(context, uri) }.getOrNull() }
                if (bytes == null) { failed++; continue }
                val body = MultipartBody.Builder().setType(MultipartBody.FORM)
                    .addFormDataPart("file", "photo.jpg", bytes.toRequestBody("image/jpeg".toMediaType())).build()
                if (runCatching { repo.client.sendBody("/api/screensaver/images", body) }.isFailure) failed++
            }
            reload()
            busy = false
            note = if (failed == 0) "Added ${plural(uris.size, "photo")}." to false else "$failed of ${uris.size} couldn't be added." to true
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Card {
            ToggleRow("Screensaver on this device", on == true, sub = "Shows a clock and photos after ${config?.idleSec ?: 120}s of no activity.", accent = Tw.emerald500) {
                ScreensaverPref.set(context, it)
            }
        }
        if (s.isAdmin) {
            Card {
                FieldLabel("Timing (admin)")
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) { Note("Idle seconds"); GlassField(idle, { idle = it.filter(Char::isDigit) }, "Idle seconds", keyboardType = KeyboardType.Number) }
                    Column(Modifier.weight(1f)) { Note("Seconds per photo"); GlassField(perImage, { perImage = it.filter(Char::isDigit) }, "Seconds per photo", keyboardType = KeyboardType.Number) }
                }
                Note("Idle 10 to 3600 seconds; each photo 2 to 600.")
                BtnPrimary(Modifier.fillMaxWidth().padding(top = 8.dp), enabled = !busy, onClick = {
                    scope.launch {
                        busy = true
                        val err = repo.write("/api/screensaver", "PUT", JSONObject().put("idleSec", idle.toIntOrNull() ?: 120).put("imageSec", perImage.toIntOrNull() ?: 12))
                        idle = ""; perImage = ""
                        reload()
                        busy = false
                        note = (err ?: "Saved.") to (err != null)
                    }
                }) { BtnText("Save timing") }
            }
            Card {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Photos", fontWeight = FontWeight.SemiBold, color = sk.title, modifier = Modifier.weight(1f))
                    if (busy) Spinner(18.dp, sk.muted)
                    else BtnGhost(onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                        BtnIcon(Lucide.ImagePlus); BtnText("Add photos")
                    }
                }
                val ids = config?.images.orEmpty()
                if (ids.isEmpty()) Note("No photos yet. The screensaver shows just the clock.")
                ids.chunked(3).forEach { row ->
                    Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        row.forEach { id ->
                            Box(Modifier.weight(1f).aspectRatio(1f).clip(RoundedCornerShape(12.dp)).background(sk.tileOffBg)) {
                                thumbs[id]?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
                                Box(
                                    Modifier.align(Alignment.TopEnd).padding(4.dp).size(28.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.55f))
                                        .pressable { deleting = id },
                                    contentAlignment = Alignment.Center,
                                ) { SIcon(Lucide.Trash2, 14.dp, Color.White) }
                            }
                        }
                        repeat(3 - row.size) { Box(Modifier.weight(1f)) }
                    }
                }
            }
        }
        note?.let { (t, err) -> if (err) ErrorNote(t) else OkNote(t) }
    }
    deleting?.let { id ->
        ConfirmDialog("Delete this photo?", "It leaves the screensaver on every device.", "Delete", onCancel = { deleting = null }) {
            deleting = null
            scope.launch {
                val err = repo.write("/api/screensaver/images/$id", "DELETE")
                thumbs.remove(id)
                reload()
                note = (err ?: "Deleted.") to (err != null)
            }
        }
    }
}

/** The per-device switch, for the TV's settings (a TV has no Screensaver section). */
@Composable
fun TvScreensaverToggle() {
    val context = LocalContext.current
    remember { ScreensaverPref.load(context) }
    val on by ScreensaverPref.on.collectAsState()
    ToggleRow("Screensaver on this TV", on == true, sub = "A clock and the house photos after a while with no remote presses. Any button wakes it.", accent = Tw.emerald500) {
        ScreensaverPref.set(context, it)
    }
    if (on != true) return
    val idle by ScreensaverPref.idle.collectAsState()
    val photo by ScreensaverPref.photo.collectAsState()
    TimeRow("Starts after", listOf(60, 120, 300, 600, 900), idle) { ScreensaverPref.setIdle(context, it) }
    TimeRow("Photo changes every", listOf(10, 30, 60, 120, 300), photo) { ScreensaverPref.setPhoto(context, it) }
}

/** Which room this TV is in, for the player's Lights. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TvRoomPicker(s: HomeState, onPicked: () -> Unit) {
    val context = LocalContext.current
    var picked by remember(s.hubId) { mutableStateOf(TvRoomPref.get(context, s.hubId)) }
    Text("Its lights and fans are in the player's Lights, so you can switch them without leaving a film.", fontSize = 13.sp, color = LocalSleek.current.muted)
    FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (r in TvLights.rooms(s)) {
            val pick = {
                TvRoomPref.set(context, s.hubId, r.id)
                picked = r.id
                onPicked()
            }
            if (r.id == picked) BtnPrimary(onClick = pick) { BtnText(r.name) } else BtnGhost(onClick = pick) { BtnText(r.name) }
        }
    }
}

@Composable
private fun TimeRow(label: String, choices: List<Int>, picked: Int?, onPick: (Int) -> Unit) {
    val sk = LocalSleek.current
    Column(Modifier.padding(top = 10.dp)) {
        Text(label, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = sk.title)
        if (picked == null) Text("Follows the house until you pick one.", fontSize = 13.sp, color = sk.muted)
        Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (sec in choices) {
                val text = if (sec < 60) "$sec s" else "${sec / 60} min"
                if (sec == picked) BtnPrimary(onClick = { onPick(sec) }) { BtnText(text) } else BtnGhost(onClick = { onPick(sec) }) { BtnText(text) }
            }
        }
    }
}
