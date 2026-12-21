package com.chandrabindu.home.ui.sleek

import android.graphics.Bitmap
import android.graphics.Color as AColor
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.annotation.OptIn
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.text.DateFormat
import java.util.Date

/** Full-screen preview of a drive file: video, audio, image, PDF or text (components/drive/DriveViewer.tsx). */
@Composable
fun DriveViewer(repo: HomeRepository, entry: DriveEntry, onClose: () -> Unit) {
    val context = LocalContext.current
    val url = repo.drive.fileUrl(entry.path)
    val token = repo.client.token
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(Modifier.fillMaxSize().background(Color.Black).systemBarsPadding().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(entry.name, color = Color.White, fontSize = 16.sp, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                IconBtn(Lucide.X, "Close", onClick = onClose)
            }
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                when (entry.kind) {
                    DriveKind.IMAGE -> ImageBody(url, token)
                    DriveKind.VIDEO, DriveKind.AUDIO -> MediaBody(url, token)
                    DriveKind.PDF -> PdfBody(url, token, entry.name)
                    DriveKind.TEXT -> TextBody(url, token)
                    else -> Text("No preview for this kind of file.", color = Tw.slate400, fontSize = 14.sp)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "${fmtSize(entry.size)} · ${DateFormat.getDateTimeInstance().format(Date(entry.mtime))} · ${if (entry.owner == "house") "House" else entry.owner}",
                    color = Tw.slate400, fontSize = 12.sp, modifier = Modifier.weight(1f),
                )
                BtnPrimary(onClick = {
                    val ok = DriveMedia.download(context, repo.drive.fileUrl(entry.path, true), token, entry.name)
                    repo.show(if (ok) "Downloading ${entry.name}" else "Couldn't start the download", error = !ok)
                }) { BtnIcon(Lucide.Download, 16.dp); BtnText("Download") }
            }
        }
    }
}

@Composable
private fun Failed(text: String = "Couldn't open this file") = Text(text, color = Tw.slate400, fontSize = 14.sp)

@Composable
private fun ImageBody(url: String?, token: String?) {
    var failed by remember(url) { mutableStateOf(false) }
    val bmp by produceState<Bitmap?>(null, url) {
        value = DriveMedia.bitmap(url, token, 2048)
        if (value == null) failed = true
    }
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val b = bmp
    when {
        b != null -> Image(
            b.asImageBitmap(), null, contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize()
                .pointerInput(Unit) {
                    // Pinch to zoom, drag to pan once zoomed in.
                    detectTransformGestures { _, pan, zoom, _ ->
                        scale = (scale * zoom).coerceIn(1f, 6f)
                        offset = if (scale == 1f) Offset.Zero else offset + pan
                    }
                }
                .graphicsLayer { scaleX = scale; scaleY = scale; translationX = offset.x; translationY = offset.y },
        )
        failed -> Failed()
        else -> Spinner(26.dp, Tw.slate400)
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun MediaBody(url: String?, token: String?) {
    val context = LocalContext.current
    var failed by remember { mutableStateOf(false) }
    val player = remember {
        // Every request carries the Bearer token: the hub has no signed links.
        val http = DefaultHttpDataSource.Factory().setDefaultRequestProperties(token?.let { mapOf("Authorization" to "Bearer $it") } ?: emptyMap())
        ExoPlayer.Builder(context).setMediaSourceFactory(DefaultMediaSourceFactory(http)).build()
    }
    DisposableEffect(player) {
        val l = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) { failed = true }
        }
        player.addListener(l)
        onDispose { player.removeListener(l); player.release() }
    }
    LaunchedEffect(url) {
        if (url == null) { failed = true; return@LaunchedEffect }
        player.setMediaItem(MediaItem.fromUri(url))
        player.prepare()
        player.playWhenReady = true
    }
    if (failed) Failed("Couldn't play this file")
    else AndroidView(
        factory = { c -> PlayerView(c).apply { this.player = player; useController = true; controllerShowTimeoutMs = 0; controllerHideOnTouch = false } },
        modifier = Modifier.fillMaxSize(),
    )
}

@Composable
private fun PdfBody(url: String?, token: String?, name: String) {
    val context = LocalContext.current
    val widthPx = with(LocalDensity.current) { LocalConfiguration.current.screenWidthDp.dp.roundToPx() }.coerceAtMost(1440)
    var failed by remember { mutableStateOf(false) }
    // PdfRenderer opens one page at a time, and must not close mid-render.
    val lock = remember { Mutex() }
    val renderer by produceState<PdfRenderer?>(null, url) {
        var file: File? = null
        var made: PdfRenderer? = null
        try {
            file = DriveMedia.toCache(context, url, token, name)
            // Not cancellable, so a renderer opened as the viewer closes is still seen (and closed) below.
            made = file?.let { f ->
                withContext(NonCancellable + Dispatchers.IO) { runCatching { PdfRenderer(ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)) }.getOrNull() }
            }
            value = made
            if (made == null) failed = true
            awaitDispose {}
        } finally {
            withContext(NonCancellable) { lock.withLock { runCatching { made?.close() } } }
            file?.delete()
        }
    }
    val r = renderer
    when {
        r != null -> LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items((0 until r.pageCount).toList()) { i ->
                val page by produceState<Bitmap?>(null, i) {
                    value = withContext(Dispatchers.IO) {
                        runCatching {
                            lock.withLock {
                                r.openPage(i).use { p ->
                                    val h = (widthPx.toFloat() * p.height / p.width).toInt().coerceAtLeast(1)
                                    Bitmap.createBitmap(widthPx, h, Bitmap.Config.ARGB_8888).also { b ->
                                        b.eraseColor(AColor.WHITE)
                                        p.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                                    }
                                }
                            }
                        }.getOrNull()
                    }
                }
                page?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxWidth(), contentScale = ContentScale.FillWidth) }
                    ?: Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) { Spinner(22.dp, Tw.slate400) }
            }
        }
        failed -> Failed()
        else -> Spinner(26.dp, Tw.slate400)
    }
}

@Composable
private fun TextBody(url: String?, token: String?) {
    val text by produceState<String?>(null, url) { value = DriveMedia.text(url, token) ?: "Couldn't read this file" }
    val t = text
    if (t == null) Spinner(26.dp, Tw.slate400)
    else Text(
        t, color = Tw.slate200, fontSize = 12.sp, lineHeight = 17.sp, fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
    )
}
