package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.scale
import com.chandrabindu.home.data.DriveCard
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
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.fmtSize
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val RECENT = 30

/** The rows move a whole row at a time (see [TvTheatre]), never just far enough to show the focused card. */
private val StayPut = object : BringIntoViewSpec {
    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float) = 0f
}

/** Along a row the focused card sits 30 % in, clear of the screen's edges, so its ring is never cut. */
private val AlongRow = object : BringIntoViewSpec {
    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float) = offset - containerSize * 0.3f
}

private val DriveCard.title get() = when (this) {
    is DriveCard.File -> MediaTitles.cleanTitle(entry.name)
    is DriveCard.Show -> series.title
}

/**
 * Theatre: videos only. The title of the focused video or series and its Play, Resume or Episodes, over
 * [TheatreBackdrop], then one row at a time: Continue watching (films and series, last watched first), Recently added
 * (both, by date), Series, and one per top-level folder. [videos] leaves out the episodes of [series].
 * [watched] changes when a player closes, so the resume places are read again. [onHero] gets the card to show behind it all.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvTheatre(
    repo: HomeRepository,
    folders: TvFolders,
    videos: List<DriveEntry>,
    series: List<Series>,
    watched: Int,
    firstCard: FocusRequester,
    restore: TvRestore?,
    onHero: (DriveCard) -> Unit,
    onSeries: (Series, TvRowData) -> Unit,
    onOpen: (DriveEntry, TvRowData) -> Unit,
) {
    if (videos.isEmpty() && series.isEmpty()) return CenterNote(Lucide.Film, "No videos yet", "Videos added to the drive show here.")
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE) }
    val saved = remember(watched) { Resume.of(prefs.all, repo.current.hubId, repo.current.session?.username) }
    val seriesPrefs = remember { context.getSharedPreferences(SeriesProgress.PREFS, Context.MODE_PRIVATE) }
    val started = remember(watched, series) {
        SeriesProgress.inProgress(seriesPrefs.all, repo.current.hubId, repo.current.session?.username, series).toMap()
    }
    // Folder rows get their own keys: a folder called "Recently added" must not clash with that row.
    val rows = remember(videos, series, saved, started) {
        listOf(
            TvRowData("Continue watching", "continue", MediaTitles.continueWatching(saved, videos, started.toList())),
            TvRowData("Recently added", "recent", MediaTitles.recentlyAdded(videos, series, RECENT)),
            TvRowData("Series", emptyList(), "series", series),
        ).filterNot { it.isEmpty } + MediaTitles.byTopFolder(videos).map { TvRowData(it.first, it.second, "folder/${it.first}") }
    }
    fun progress(e: DriveEntry): Float? = Resume.parse(saved[e.path])?.let { (p, d) -> if (Resume.shouldOffer(p, d)) p.toFloat() / d else null }

    // Kept as a row's key and a card's id, so Play on the hero always starts from the rows as they are now.
    var focused by remember { mutableStateOf<Pair<String, String>?>(null) }
    // The backdrop follows focus only once it settles, so scrolling along a row fetches nothing.
    var settled by remember { mutableStateOf(focused) }
    LaunchedEffect(focused) {
        delay(300)
        settled = focused
    }
    val hero = remember(rows, settled) { pickIn(rows, settled) }
    LaunchedEffect(hero.card) { onHero(hero.card) }
    // Not saved: a rebuilt screen starts at the first row, where focus lands and the title comes from.
    val column = remember { LazyListState() }
    val scope = rememberCoroutineScope()
    RestoreFocus(restore, rows, column, firstCard)

    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).padding(horizontal = SafeX)) {
            when (val c = hero.card) {
                is DriveCard.File -> {
                    val resumeAt = progress(c.entry)?.let { Resume.parse(saved[c.id])?.first }
                    Hero(
                        c.title, listOfNotNull(MediaTitles.topFolder(c.id), fmtSize(c.entry.size)).joinToString("  ·  "), c.entry.description,
                        Lucide.Play, if (resumeAt != null) "Resume from ${Resume.clock(resumeAt)}" else "Play",
                    ) { onOpen(c.entry, hero.row) }
                }
                is DriveCard.Show -> Hero(c.title, seriesInfo(c.series), c.series.description, Lucide.List, "Episodes") { onSeries(c.series, hero.row) }
            }
        }
        // As tall as one row, and each row fills it: whichever row has focus is whole, always in the same place.
        CompositionLocalProvider(LocalBringIntoViewSpec provides StayPut) {
            LazyColumn(Modifier.fillMaxWidth().height(videoRowHeight()), state = column) {
                itemsIndexed(rows, key = { _, row -> row.key }) { i, row ->
                    Box(Modifier.fillParentMaxHeight().onFocusChanged { if (it.hasFocus) scope.launch { column.animateScrollToItem(i) } }) {
                        CompositionLocalProvider(LocalBringIntoViewSpec provides AlongRow) {
                            TvRow(
                                repo, folders, row, if (i == 0) firstCard else null, restore,
                                progress = ::progress, seriesProgress = { started[it] }, edge = SafeX,
                                onFocus = { focused = row.key to it.id }, onSeries = { onSeries(it, row) },
                            ) { onOpen(it, row) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Hero(title: String, info: String, about: String?, icon: ImageVector, action: String, onPlay: () -> Unit) {
    Column(Modifier.widthIn(max = 620.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(title, color = Color.White, fontSize = 34.sp, lineHeight = 40.sp, fontWeight = FontWeight.Bold, maxLines = if (about != null) 1 else 2, overflow = TextOverflow.Ellipsis)
        Text(info, color = Tw.slate300, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        // With it the title keeps to one line: three lines of this and the row below both fit. With larger text this gives way, not the button.
        about?.let { Text(it, color = Tw.slate200, fontSize = 16.sp, lineHeight = 21.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false)) }
        BtnPrimary(Modifier.padding(top = 4.dp), padding = PaddingValues(horizontal = 22.dp, vertical = 12.dp), onClick = onPlay) {
            BtnIcon(icon, 20.dp)
            BtnText(action, 18)
        }
    }
}

/**
 * What fills the screen behind Theatre: [card]'s fanart (or poster), else a frame of the film, else its
 * tile colour, faded to black under the text and the rows. A tall poster shows its top part.
 * One full-size picture is held at a time: while the next one loads, a tiny copy of the last stands in for it.
 */
@Composable
internal fun TheatreBackdrop(repo: HomeRepository, folders: TvFolders, card: DriveCard?) {
    val screen = LocalWindowInfo.current.containerSize.width.coerceIn(640, 1920)
    var picture by remember { mutableStateOf<Bitmap?>(null) }
    var tile by remember { mutableStateOf(Color.Black) }
    // Under the picture while it fades in: the one before it.
    var lastPicture by remember { mutableStateOf<Bitmap?>(null) }
    var lastTile by remember { mutableStateOf(Color.Black) }
    val shown = remember { Animatable(0f) }
    LaunchedEffect(card) {
        if (card == null) return@LaunchedEffect
        if (shown.value > 0f) {
            lastPicture = picture?.let { it.scale(160, (160 * it.height / it.width).coerceAtLeast(1)) }
            lastTile = tile
            shown.snapTo(0f)
        }
        picture = null
        val token = repo.client.token
        val (art, film) = when (card) {
            is DriveCard.File -> folders.art(card.entry) to card.entry
            is DriveCard.Show -> folders.seriesArt(card.series) to card.series.episodes.first().entry
        }
        picture = art?.backdrop?.let { DriveMedia.bitmap(repo.drive.fileUrl(it.path), token, screen, cache = false) }
            ?: DriveMedia.bitmap(repo.drive.thumbUrl(film.path, backdrop = true), token, 1280, cache = false)
        tile = tileColor(card.title)
        shown.animateTo(1f, tween(250))
        lastPicture = null
    }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        Backing(lastPicture, lastTile)
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = shown.value }) { Backing(picture, tile) }
        Box(Modifier.fillMaxSize().background(FromLeft).background(BehindTopBar).background(ToBlack))
    }
}

@Composable
private fun Backing(picture: Bitmap?, tile: Color) {
    if (picture != null) Image(picture.asImageBitmap(), null, Modifier.fillMaxSize(), alignment = Alignment.TopCenter, contentScale = ContentScale.Crop)
    else Box(Modifier.fillMaxSize().background(tile))
}

/** Black going from [from] to [to] opacity between two points, eased at both ends so no line shows where it starts or stops. */
private fun fade(from: Float, to: Float, start: Float, end: Float) = Array(17) {
    val t = it / 16f
    start + (end - start) * t to Color.Black.copy(alpha = from + (to - from) * t * t * (3 - 2 * t))
}

// The rows start a little past half way down: about 80 % black there.
private val ToBlack = Brush.verticalGradient(*fade(0f, 1f, 0.1f, 0.75f))
private val FromLeft = Brush.horizontalGradient(*fade(0.8f, 0f, 0.2f, 0.95f))
private val BehindTopBar = Brush.verticalGradient(*fade(0.62f, 0f, 0.03f, 0.32f))
