package com.chandrabindu.home.ui.tv

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.TvSeek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.RoundedXl
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import kotlinx.coroutines.delay

/**
 * Music: the row's songs as one playlist, so it plays on to the next. Select plays and pauses,
 * left and right seek, up and down (or previous and next) change track. Stops when you leave.
 */
@Composable
internal fun TvAudio(repo: HomeRepository, start: DriveEntry, row: List<DriveEntry>) {
    val songs = remember { row.filter { it.kind == DriveKind.AUDIO }.ifEmpty { listOf(start) } }
    val urls = remember { songs.map { repo.drive.fileUrl(it.path) } }
    val player = rememberDrivePlayer(repo)
    var index by remember { mutableIntStateOf(songs.indexOfFirst { it.path == start.path }.coerceAtLeast(0)) }
    var failed by remember { mutableStateOf(urls.any { it == null }) }
    var playing by remember { mutableStateOf(false) }
    var pos by remember { mutableLongStateOf(0L) }
    var dur by remember { mutableLongStateOf(0L) }

    DisposableEffect(player) {
        val l = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) { failed = true }
            override fun onIsPlayingChanged(isPlaying: Boolean) { playing = isPlaying }
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                index = player.currentMediaItemIndex
                failed = false
            }
        }
        player.addListener(l)
        onDispose { player.removeListener(l) }
    }
    LaunchedEffect(Unit) {
        if (failed) return@LaunchedEffect
        player.setMediaItems(urls.map { MediaItem.fromUri(it!!) }, index, 0)
        player.prepare()
        player.play()
    }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { player.pause() }
    IdleWhilePlaying(playing)
    LaunchedEffect(Unit) {
        while (true) {
            pos = player.currentPosition
            dur = player.duration.coerceAtLeast(0)
            delay(500)
        }
    }

    val song = songs[index]
    val title = MediaTitles.cleanTitle(song.name)
    val cover by produceState<Bitmap?>(null, song.path) {
        value = null
        value = DriveMedia.bitmap(repo.drive.thumbUrl(song.path), repo.client.token, 320, cache = false)
    }
    // A song that failed leaves the player stopped; moving to another one starts it again.
    fun retry() { if (player.playerError != null) { player.prepare(); player.play() } }
    val fr = rememberKeyFocus()
    Box(
        Modifier.fillMaxSize().focusRequester(fr).focusable().onKeyEvent { e ->
            if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
            when {
                e.isSelect() || e.key == Key.MediaPlayPause || e.key == Key.Spacebar -> { if (e.repeat() == 0) player.playWhenReady = !player.playWhenReady; true }
                e.key == Key.MediaPlay -> { player.play(); true }
                e.key == Key.MediaPause -> { player.pause(); true }
                e.key == Key.DirectionLeft || e.key == Key.MediaRewind -> {
                    TvSeek.step(e.repeat()).takeIf { it > 0 }?.let { player.seekTo(TvSeek.target(player.currentPosition, player.duration.coerceAtLeast(0), -it)) }; true
                }
                e.key == Key.DirectionRight || e.key == Key.MediaFastForward -> {
                    TvSeek.step(e.repeat()).takeIf { it > 0 }?.let { player.seekTo(TvSeek.target(player.currentPosition, player.duration.coerceAtLeast(0), it)) }; true
                }
                // Back to the start of the song first, as music players do.
                e.key == Key.DirectionUp || e.key == Key.MediaPrevious -> { if (e.repeat() == 0) { player.seekToPrevious(); retry() }; true }
                e.key == Key.DirectionDown || e.key == Key.MediaNext -> { if (e.repeat() == 0 && player.hasNextMediaItem()) { player.seekToNextMediaItem(); retry() }; true }
                else -> false
            }
        },
        contentAlignment = Alignment.Center,
    ) {
        Row(Modifier.padding(64.dp), horizontalArrangement = Arrangement.spacedBy(48.dp), verticalAlignment = Alignment.CenterVertically) {
            val art = Modifier.size(320.dp).clip(RoundedXl)
            cover?.let { Image(it.asImageBitmap(), null, art, contentScale = ContentScale.Crop) } ?: TitleTile(title, DriveKind.AUDIO, art, big = true)
            Column(Modifier.widthIn(max = 640.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(title, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text("Song ${index + 1} of ${songs.size}", color = Tw.slate400, fontSize = 18.sp)
                ProgressLine(if (dur > 0) pos.toFloat() / dur else 0f)
                Text(if (dur > 0) "${Resume.clock(pos)} / ${Resume.clock(dur)}" else Resume.clock(pos), color = Tw.slate300, fontSize = 18.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(28.dp), verticalAlignment = Alignment.CenterVertically) {
                    SIcon(Icons.Filled.SkipPrevious, 36.dp, Tw.slate400)
                    SIcon(if (playing) Icons.Filled.Pause else Lucide.Play, 48.dp, Color.White)
                    SIcon(Icons.Filled.SkipNext, 36.dp, if (index < songs.size - 1) Tw.slate400 else Tw.slate700)
                }
                if (failed) Note("Couldn't play this song") else Text("Up and down change song, left and right seek", color = Tw.slate500, fontSize = 15.sp)
            }
        }
    }
}
