package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesProgress
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.Rounded2xl
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.fmtSize
import kotlinx.coroutines.delay

private const val RECENT = 30

/** What the hero shows: a video, or a [series] (with its first episode for a fallback picture). */
private data class Pick(val e: DriveEntry, val series: Series?, val row: TvRowData)

// Files come before series in a row.
private fun firstPick(row: TvRowData) = row.entries.firstOrNull()?.let { Pick(it, null, row) } ?: row.series.first().let { Pick(it.episodes.first().entry, it, row) }

/**
 * Theatre: videos only. A backdrop of the focused video with its title and Play or Resume, then
 * rows: Continue watching (films and series in progress), Recently added, Series, and one per top-level folder. [videos] leaves
 * out the episodes of [series]. [watched] changes when a player closes, so the resume places are read again.
 */
@Composable
internal fun TvTheatre(
    repo: HomeRepository,
    folders: TvFolders,
    videos: List<DriveEntry>,
    series: List<Series>,
    watched: Int,
    firstCard: FocusRequester,
    restore: TvRestore?,
    onSeries: (Series, TvRowData) -> Unit,
    onOpen: (DriveEntry, TvRowData) -> Unit,
) {
    if (videos.isEmpty() && series.isEmpty()) return CenterNote(Lucide.Film, "No videos yet", "Videos added to the drive show here.")
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE) }
    val saved = remember(watched) { prefs.all }
    val seriesPrefs = remember { context.getSharedPreferences(SeriesProgress.PREFS, Context.MODE_PRIVATE) }
    val started = remember(watched, series) {
        SeriesProgress.inProgress(seriesPrefs.all, repo.current.hubId, repo.current.session?.username, series).toMap()
    }
    // Folder rows get their own keys: a folder called "Recently added" must not clash with that row.
    val rows = remember(videos, series, saved, started) {
        listOf(
            // Series being watched sit after the films there, and open the series screen.
            TvRowData("Continue watching", MediaTitles.continueWatching(saved, videos), "continue", started.keys.toList()),
            TvRowData("Recently added", videos.take(RECENT), "recent"),
            TvRowData("Series", emptyList(), "series", series),
        ).filterNot { it.isEmpty } + MediaTitles.byTopFolder(videos).map { TvRowData(it.first, it.second, "folder/${it.first}") }
    }
    fun progress(e: DriveEntry): Float? = Resume.parse(saved[e.path] as? String)?.let { (p, d) -> if (Resume.shouldOffer(p, d)) p.toFloat() / d else null }

    // Keyed to the rows, so Play on the hero always starts from the rows as they are now.
    var focused by remember(rows) { mutableStateOf(firstPick(rows.first())) }
    // The backdrop follows focus only once it settles, so scrolling along a row fetches nothing.
    var hero by remember(rows) { mutableStateOf(focused) }
    LaunchedEffect(focused) {
        delay(300)
        hero = focused
    }
    val column = rememberLazyListState()
    RestoreFocus(restore, rows, column, firstCard)

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        val h = hero
        Hero(repo, folders, h.e, h.series, progress(h.e)?.let { Resume.parse(saved[h.e.path] as? String)?.first }) {
            if (h.series != null) onSeries(h.series, h.row) else onOpen(h.e, h.row)
        }
        LazyColumn(Modifier.weight(1f), state = column, verticalArrangement = Arrangement.spacedBy(16.dp), contentPadding = PaddingValues(bottom = 48.dp)) {
            items(rows, key = { it.key }) { row ->
                TvRow(
                    repo, folders, row, if (row === rows.first()) firstCard else null, restore,
                    progress = ::progress, seriesProgress = { started[it] }, onFocus = { focused = Pick(it, null, row) },
                    onFocusSeries = { focused = Pick(it.episodes.first().entry, it, row) }, onSeries = { onSeries(it, row) },
                ) { onOpen(it, row) }
            }
        }
    }
}

@Composable
private fun Hero(repo: HomeRepository, folders: TvFolders, e: DriveEntry, series: Series?, resumeAt: Long?, onPlay: () -> Unit) {
    val title = series?.title ?: MediaTitles.cleanTitle(e.name)
    val screen = LocalWindowInfo.current.containerSize.width.coerceIn(640, 1920)
    // One backdrop at a time: the old one is let go before the next is fetched. The folder's
    // fanart (or poster) first, then a frame from the film, else the coloured tile.
    val bmp by produceState<Bitmap?>(null, e.path, series) {
        value = null
        val token = repo.client.token
        value = (if (series != null) folders.seriesArt(series) else folders.art(e))?.backdrop?.let { DriveMedia.bitmap(repo.drive.fileUrl(it.path), token, screen, cache = false) }
            ?: DriveMedia.bitmap(repo.drive.thumbUrl(e.path, backdrop = true), token, 1280, cache = false)
    }
    Box(Modifier.fillMaxWidth().height(230.dp).clip(Rounded2xl).background(tileColor(title))) {
        bmp?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Black.copy(alpha = 0.88f), Color.Black.copy(alpha = 0.55f), Color.Transparent))))
        Column(Modifier.fillMaxHeight().padding(28.dp).widthIn(max = 560.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val info = if (series != null) seriesInfo(series) else listOfNotNull(MediaTitles.topFolder(e.path), fmtSize(e.size)).joinToString("  ·  ")
            Text(info, color = Tw.slate300, fontSize = 17.sp, maxLines = 1)
            Box(Modifier.weight(1f))
            BtnPrimary(padding = PaddingValues(horizontal = 22.dp, vertical = 12.dp), onClick = onPlay) {
                BtnIcon(if (series != null) Lucide.List else Lucide.Play, 20.dp)
                BtnText(if (series != null) "Episodes" else if (resumeAt != null) "Resume from ${Resume.clock(resumeAt)}" else "Play", 18)
            }
        }
    }
}
