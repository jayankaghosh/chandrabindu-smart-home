package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.edit
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesProgress
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.RoundedXl
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.pressable

/** "3 seasons  ·  24 episodes", or just the episodes for one season. */
internal fun seriesInfo(s: Series): String {
    val eps = "${s.episodes.size} episode${if (s.episodes.size == 1) "" else "s"}"
    return if (s.seasons.size > 1) "${s.seasons.size} seasons  ·  $eps" else eps
}

/**
 * A series in a row: its folder's poster (else a frame of the first episode, else a coloured tile) and its title.
 * With [progress], the badge names the episode Resume plays and a line shows how far in it is.
 */
@Composable
internal fun SeriesCard(
    repo: HomeRepository, folders: TvFolders, s: Series, modifier: Modifier = Modifier, progress: SeriesProgress? = null,
    onFocus: () -> Unit, onClick: () -> Unit,
) {
    val next = s.resume(progress)
    val first = s.episodes.first().entry
    val bmp by produceState<Bitmap?>(null, s.folder) {
        val token = repo.client.token
        value = folders.seriesArt(s)?.poster?.let { DriveMedia.bitmap(repo.drive.fileUrl(it.path), token, 480, cache = true) }
            ?: DriveMedia.bitmap(repo.drive.thumbUrl(first.path), token, 320, cache = false)
    }
    Column(modifier.width(cardWidth(DriveKind.VIDEO)), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(16f / 9f)
                .onFocusChanged { if (it.isFocused) onFocus() }
                .pressable(onClick = onClick).clip(RoundedXl),
        ) {
            bmp?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } ?: TitleTile(s.title, DriveKind.VIDEO, Modifier.fillMaxSize())
            Text(
                next?.let { (ep, _) -> if (progress?.finished == true) "Next: ${ep.code}" else ep.code } ?: seriesInfo(s), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium,
                modifier = Modifier.align(Alignment.BottomStart).padding(8.dp).clip(RoundedXl).background(Color.Black.copy(alpha = 0.6f)).padding(horizontal = 8.dp, vertical = 3.dp),
            )
            if (next != null && progress != null && !progress.finished && progress.dur > 0) {
                ProgressLine(progress.pos.toFloat() / progress.dur, Modifier.align(Alignment.BottomCenter).padding(8.dp).padding(bottom = 28.dp), 4.dp)
            }
        }
        Text(s.title, fontSize = 16.sp, fontWeight = FontWeight.Medium, color = LocalSleek.current.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/**
 * A series, full screen: title, Resume (or Play), a Season picker and that season's episodes.
 * Where it was left is kept on this TV per hub, user and series folder, saved as the player goes.
 * Focus starts on Resume / Play, and comes back to the episode just watched after the player. Back closes it.
 */
@Composable
internal fun TvSeriesScreen(repo: HomeRepository, folders: TvFolders, series: Series, onClose: () -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(SeriesProgress.PREFS, Context.MODE_PRIVATE) }
    val key = remember { SeriesProgress.key(repo.current.hubId, repo.current.session?.username, series.id) }
    var progress by remember { mutableStateOf(SeriesProgress.parse(prefs.getString(key, null))) }
    val resume = series.resume(progress)
    var season by remember { mutableIntStateOf(resume?.first?.season ?: series.seasons.first()) }
    var playing by remember { mutableStateOf<Pair<Episode, Long?>?>(null) }
    var returned by remember { mutableIntStateOf(0) }
    val top = remember { FocusRequester() }
    val seasonChip = remember { FocusRequester() }
    val watchedRow = remember { FocusRequester() }
    val list = rememberLazyListState()
    val episodes = series.season(season)

    fun save(e: DriveEntry, pos: Long, dur: Long) {
        val p = SeriesProgress(e.path, pos, dur, System.currentTimeMillis())
        prefs.edit { putString(key, p.format()) }
        progress = p
    }

    // Show the last-watched episode when its season opens.
    LaunchedEffect(season) {
        val i = episodes.indexOfFirst { it.entry.path == progress?.path }
        list.scrollToItem(i.coerceAtLeast(0))
    }

    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // In the dialog's own composition, so the button is there to take focus.
        // After the player, the episode just watched (once its season shows); at first, or if it can't, Resume / Play.
        LaunchedEffect(returned) {
            withFrameNanos { }
            val i = episodes.indexOfFirst { it.entry.path == progress?.path }
            if (returned > 0 && i >= 0) {
                list.scrollToItem(i)
                withFrameNanos { }
                if (runCatching { watchedRow.requestFocus() }.isSuccess) return@LaunchedEffect
            }
            runCatching { top.requestFocus() }
        }
        Box(Modifier.fillMaxSize().background(Tw.slate900).onPreviewKeyEvent { Idle.touched(); false }) {
            Backdrop(repo, folders, series)
            Column(Modifier.fillMaxSize().padding(horizontal = 56.dp, vertical = 40.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(series.title, color = Color.White, fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.Bold, maxLines = if (series.description != null) 1 else 2, overflow = TextOverflow.Ellipsis)
                series.description?.let { Text(it, color = Tw.slate200, fontSize = 16.sp, lineHeight = 21.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 720.dp)) }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    BtnPrimary(Modifier.focusRequester(top), padding = PaddingValues(horizontal = 22.dp, vertical = 12.dp), onClick = {
                        playing = resume?.let { it.first to it.second } ?: (series.episodes.first() to 0L)
                    }) {
                        BtnIcon(Lucide.Play, 20.dp)
                        BtnText(series.playLabel(progress), 18)
                    }
                    Text(seriesInfo(series), color = Tw.slate300, fontSize = 18.sp)
                }
                LazyRow(
                    Modifier.padding(top = 12.dp).focusRestorer(seasonChip).focusGroup(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(horizontal = 6.dp, vertical = 6.dp),
                ) {
                    items(series.seasons, key = { it }) { n ->
                        SeasonChip(n, n == season, if (n == season) Modifier.focusRequester(seasonChip) else Modifier) { season = n }
                    }
                }
                LazyColumn(
                    Modifier.weight(1f).focusRestorer().focusGroup(), state = list,
                    verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                ) {
                    items(episodes, key = { it.entry.path }) { ep ->
                        val p = progress?.takeIf { it.path == ep.entry.path }
                        EpisodeRow(ep, p, if (p != null) Modifier.focusRequester(watchedRow) else Modifier) { playing = ep to null }
                    }
                }
            }
        }
        playing?.let { (ep, at) ->
            TvPlayer(repo, folders, ep.entry, series.entries, series, at, ::save) {
                playing = null
                // Open the season of the episode watched last, and focus it again.
                series.episodes.firstOrNull { it.entry.path == progress?.path }?.let { season = it.season }
                returned++
            }
        }
    }
}

/** The series' backdrop (fanart.jpg and the like, else its poster) faded into the screen behind the text. */
@Composable
private fun Backdrop(repo: HomeRepository, folders: TvFolders, series: Series) {
    val screen = LocalWindowInfo.current.containerSize.width.coerceIn(640, 1920)
    val bmp by produceState<Bitmap?>(null, series.folder) {
        val token = repo.client.token
        value = folders.seriesArt(series)?.backdrop?.let { DriveMedia.bitmap(repo.drive.fileUrl(it.path), token, screen, cache = false) }
            ?: DriveMedia.bitmap(repo.drive.thumbUrl(series.episodes.first().entry.path, backdrop = true), token, 1280, cache = false)
    }
    Box(Modifier.fillMaxWidth().fillMaxHeight(0.62f)) {
        bmp?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Black.copy(alpha = 0.85f), Color.Black.copy(alpha = 0.4f), Color.Transparent))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Tw.slate900))))
    }
}

@Composable
private fun SeasonChip(n: Int, active: Boolean, modifier: Modifier, onSelect: () -> Unit) {
    Box(
        // Moving along the seasons shows each one's episodes; Select does the same.
        modifier.onFocusChanged { if (it.isFocused && !active) onSelect() }.pressable(onClick = onSelect)
            .clip(RoundedXl).background(if (active) Color.White else Color.White.copy(alpha = 0.1f)).padding(horizontal = 18.dp, vertical = 9.dp),
    ) {
        Text(Series.seasonLabel(n), color = if (active) Tw.slate900 else Tw.slate200, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** An episode: its number, title and what happens in it. The last-watched one is marked, with how far in it got. */
@Composable
private fun EpisodeRow(ep: Episode, last: SeriesProgress?, modifier: Modifier, onClick: () -> Unit) {
    Box(modifier.fillMaxWidth().pressable(pressedScale = 0.99f, onClick = onClick).clip(RoundedXl).background(Color.White.copy(alpha = if (last != null) 0.12f else 0.05f))) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 20.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("${ep.number}", color = Tw.slate400, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(44.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text(ep.label, color = Color.White, fontSize = 20.sp, lineHeight = 26.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    if (last != null) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            SIcon(if (last.finished) Lucide.Check else Lucide.Play, 16.dp, Tw.sky300)
                            Text(if (last.finished) "Watched last" else "Last watched, ${Resume.clock(last.pos)}", color = Tw.sky300, fontSize = 15.sp)
                        }
                    }
                }
                ep.description?.let { Text(it, color = Tw.slate300, fontSize = 15.sp, lineHeight = 19.sp, maxLines = 2, overflow = TextOverflow.Ellipsis) }
            }
        }
        if (last != null && last.dur > 0) ProgressLine(last.pos.toFloat() / last.dur, Modifier.align(Alignment.BottomCenter), height = 4.dp)
    }
}
