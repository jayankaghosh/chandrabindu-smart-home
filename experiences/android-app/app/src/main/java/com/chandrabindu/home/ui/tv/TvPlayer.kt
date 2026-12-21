package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import androidx.annotation.OptIn
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.edit
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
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
import com.chandrabindu.home.data.DriveNav
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.TvSeek
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlinx.coroutines.delay

/**
 * Full screen on the TV: a film or song with the remote (Select plays and pauses, left and right
 * seek, Back closes), or a photo with left and right for the folder's other photos.
 */
@Composable
fun TvPlayer(repo: HomeRepository, start: DriveEntry, folder: List<DriveEntry>, onClose: () -> Unit) {
    var entry by remember { mutableStateOf(start) }
    // The remote's keys land in this window, not the activity, so keep the app's screensaver away while it's open.
    LaunchedEffect(Unit) {
        while (true) {
            Idle.touched()
            delay(5_000)
        }
    }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            if (entry.kind == DriveKind.IMAGE) {
                TvImage(repo, entry, folder) { dir -> DriveNav.neighbour(folder, entry.path, dir)?.let { entry = it } }
            } else {
                TvMedia(repo, entry)
            }
        }
    }
}

/** Focus for the remote's keys once the screen has composed. */
@Composable
private fun rememberKeyFocus(ready: Boolean = true): FocusRequester {
    val fr = remember { FocusRequester() }
    LaunchedEffect(ready) {
        if (!ready) return@LaunchedEffect
        withFrameNanos { }
        runCatching { fr.requestFocus() }
    }
    return fr
}

private fun KeyEvent.repeat() = nativeKeyEvent.repeatCount

@Composable
private fun Note(text: String, modifier: Modifier = Modifier) = Text(text, color = Tw.slate400, fontSize = 20.sp, modifier = modifier)

@Composable
private fun TvImage(repo: HomeRepository, entry: DriveEntry, folder: List<DriveEntry>, step: (Int) -> Unit) {
    val token = repo.client.token
    var failed by remember(entry.path) { mutableStateOf(false) }
    val bmp by produceState<Bitmap?>(null, entry.path) {
        value = DriveMedia.bitmap(repo.drive.fileUrl(entry.path), token, 1920)
        if (value == null) failed = true
    }
    val images = remember(folder) { folder.filter { it.kind == DriveKind.IMAGE } }
    val fr = rememberKeyFocus()
    Box(
        Modifier.fillMaxSize().focusRequester(fr).focusable().onKeyEvent { e ->
            if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
            when (e.key) {
                Key.DirectionLeft, Key.MediaRewind, Key.MediaPrevious -> { if (e.repeat() == 0) step(-1); true }
                Key.DirectionRight, Key.MediaFastForward, Key.MediaNext -> { if (e.repeat() == 0) step(1); true }
                else -> false
            }
        },
        contentAlignment = Alignment.Center,
    ) {
        val b = bmp
        when {
            b != null -> Image(b.asImageBitmap(), entry.name, Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
            failed -> Note("Couldn't open this photo")
            else -> Spinner(32.dp, Tw.slate400)
        }
        val i = images.indexOfFirst { it.path == entry.path }
        Text(
            if (i >= 0) "${entry.name}  ${i + 1} / ${images.size}" else entry.name, color = Color.White.copy(alpha = 0.8f), fontSize = 16.sp,
            maxLines = 1, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 27.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.5f)).padding(horizontal = 14.dp, vertical = 6.dp),
        )
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun TvMedia(repo: HomeRepository, entry: DriveEntry) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE) }
    // Taken once: a Wi-Fi re-check that blanks the address for a moment must not restart the film.
    val url = remember { repo.drive.fileUrl(entry.path) }
    val saved = remember { Resume.parse(prefs.getString(entry.path, null))?.takeIf { Resume.shouldOffer(it.first, it.second) } }
    var asking by remember { mutableStateOf(saved != null) }
    var failed by remember { mutableStateOf(url == null) }
    var playing by remember { mutableStateOf(false) }
    var buffering by remember { mutableStateOf(true) }
    var pos by remember { mutableLongStateOf(0L) }
    var dur by remember { mutableLongStateOf(0L) }
    var poke by remember { mutableIntStateOf(0) }
    var showBar by remember { mutableStateOf(true) }
    val player = remember {
        // Every request carries the Bearer token; seeks ask the hub for a byte range, never the whole file.
        val http = DefaultHttpDataSource.Factory().setDefaultRequestProperties(repo.client.token?.let { mapOf("Authorization" to "Bearer $it") } ?: emptyMap())
        ExoPlayer.Builder(context).setMediaSourceFactory(DefaultMediaSourceFactory(http)).build()
    }

    // Kept while the question is open, and only once the length is known, so a failed or unanswered open never wipes it.
    fun save() {
        val d = player.duration
        if (asking || d <= 0) return
        val p = player.currentPosition
        prefs.edit { if (Resume.shouldOffer(p, d)) putString(entry.path, Resume.format(p, d)) else remove(entry.path) }
    }

    DisposableEffect(player) {
        val l = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) { failed = true }
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                playing = isPlaying
                if (!isPlaying) save()
            }
            override fun onPlaybackStateChanged(state: Int) {
                buffering = state == Player.STATE_BUFFERING
                if (state == Player.STATE_ENDED) save()
            }
        }
        player.addListener(l)
        onDispose {
            save()
            player.removeListener(l)
            player.release()
        }
    }
    LaunchedEffect(Unit) {
        if (url == null) return@LaunchedEffect
        player.setMediaItem(MediaItem.fromUri(url))
        player.prepare()
        player.playWhenReady = !asking
    }
    // Home on the remote leaves the app running: stop the sound and remember the place.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) {
        player.pause()
        save()
    }
    LaunchedEffect(Unit) {
        var ticks = 0
        while (true) {
            pos = player.currentPosition
            dur = player.duration.coerceAtLeast(0)
            // Also every 10 s, in case the TV is switched off at the wall mid-film.
            if (playing && ++ticks % 20 == 0) save()
            delay(500)
        }
    }
    LaunchedEffect(poke) {
        showBar = true
        delay(3_000)
        showBar = false
    }

    fun toggle() {
        if (player.playbackState == Player.STATE_ENDED) {
            player.seekTo(0)
            player.play()
        } else {
            player.playWhenReady = !player.playWhenReady
        }
    }
    fun seek(dir: Int, repeat: Int) {
        val step = TvSeek.step(repeat)
        if (step > 0) player.seekTo(TvSeek.target(player.currentPosition, player.duration.coerceAtLeast(0), dir * step))
    }

    val fr = rememberKeyFocus(ready = !asking)
    Box(
        Modifier.fillMaxSize().then(
            if (asking) Modifier
            else Modifier.focusRequester(fr).focusable().onKeyEvent { e ->
                if (e.type != KeyEventType.KeyDown || failed) return@onKeyEvent false
                val handled = when (e.key) {
                    Key.DirectionCenter, Key.Enter, Key.NumPadEnter, Key.MediaPlayPause, Key.Spacebar -> { if (e.repeat() == 0) toggle(); true }
                    Key.MediaPlay -> { player.play(); true }
                    Key.MediaPause -> { player.pause(); true }
                    Key.DirectionLeft, Key.MediaRewind -> { seek(-1, e.repeat()); true }
                    Key.DirectionRight, Key.MediaFastForward -> { seek(1, e.repeat()); true }
                    Key.DirectionUp, Key.DirectionDown -> true
                    else -> false
                }
                if (handled) poke++
                handled
            },
        ),
        contentAlignment = Alignment.Center,
    ) {
        AndroidView(
            factory = { c -> PlayerView(c).apply { this.player = player; useController = false; isFocusable = false } },
            update = { it.keepScreenOn = playing },
            modifier = Modifier.fillMaxSize(),
        )
        if (entry.kind == DriveKind.AUDIO) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                SIcon(Lucide.Music, 96.dp, Tw.slate400)
                Text(entry.name, color = Color.White, fontSize = 24.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        when {
            failed -> Note("Couldn't play this file")
            buffering && !asking -> Spinner(40.dp, Tw.slate300)
        }

        if (!failed && !asking && (showBar || !playing)) {
            Column(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                    .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f))))
                    .padding(horizontal = 48.dp, vertical = 27.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    SIcon(if (playing) Icons.Filled.Pause else Lucide.Play, 28.dp, Color.White)
                    Text(entry.name, color = Color.White, fontSize = 22.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(if (dur > 0) "${Resume.clock(pos)} / ${Resume.clock(dur)}" else Resume.clock(pos), color = Tw.slate300, fontSize = 18.sp)
                }
                Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.25f))) {
                    if (dur > 0) Box(Modifier.fillMaxWidth((pos.toFloat() / dur).coerceIn(0f, 1f)).height(6.dp).background(Tw.sky500))
                }
            }
        }

        if (asking && saved != null) {
            Column(
                Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).background(Color.Black.copy(alpha = 0.8f)).padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                Text(entry.name, color = Color.White, fontSize = 22.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    BtnPrimary(Modifier.tvInitialFocus(), onClick = {
                        player.seekTo(saved.first)
                        asking = false
                        player.play()
                    }) { BtnIcon(Lucide.Play, 20.dp); BtnText("Resume from ${Resume.clock(saved.first)}", 18) }
                    BtnGhost(onClick = {
                        asking = false
                        player.play()
                    }) { BtnText("Start over", 18) }
                }
            }
        }
    }
}
