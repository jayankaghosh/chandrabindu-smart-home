package com.chandrabindu.home.ui.tv

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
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
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesProgress
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.RoundedXl
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.pressable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async

/** A row on the Library or Theatre: its label and its cards in order. [key] is unique on the screen. */
internal data class TvRowData(val label: String, val key: String, val cards: List<DriveCard>) {
    /** Files first, then series. */
    constructor(label: String, entries: List<DriveEntry>, key: String = label, series: List<Series> = emptyList()) :
        this(label, key, entries.map { DriveCard.File(it) } + series.map { DriveCard.Show(it) })

    /** The row's files alone: what the player moves through. */
    val entries: List<DriveEntry> get() = cards.mapNotNull { (it as? DriveCard.File)?.entry }

    /** What [TvRestore.path] matches, in card order. */
    val paths: List<String> get() = cards.map { it.id }
    val isEmpty: Boolean get() = cards.isEmpty()
}

/** The card Theatre is showing, in the row it was reached from. */
internal data class TvPick(val row: TvRowData, val card: DriveCard)

/** The card [at] (a row's key and a card's id) as the rows are now, or the first card if it has gone. */
internal fun pickIn(rows: List<TvRowData>, at: Pair<String, String>?): TvPick {
    val row = rows.firstOrNull { it.key == at?.first }
    val card = row?.cards?.firstOrNull { it.id == at?.second } ?: return TvPick(rows.first(), rows.first().cards.first())
    return TvPick(row, card)
}

/** The card to focus again once the player (or a series) closes: the last one opened, in the row it was opened from. [n] makes each close new. */
internal data class TvRestore(val row: String, val path: String, val n: Int)

/**
 * Folder listings for posters and subtitle files, each folder listed at most once while Drive
 * is open and only when something from it is on screen. Used from the main thread only.
 */
internal class TvFolders(private val repo: HomeRepository, private val scope: CoroutineScope) {
    private val lists = HashMap<String, Deferred<List<DriveEntry>?>>()

    suspend fun get(folder: String): List<DriveEntry>? {
        val d = lists.getOrPut(folder) { scope.async { try { repo.drive.list("shared", folder).entries } catch (_: DriveException) { null } } }
        return d.await().also { if (it == null) lists.remove(folder) } // a failed listing is tried again next time
    }

    suspend fun art(e: DriveEntry): MediaTitles.Artwork? {
        val folder = e.path.substringBeforeLast('/', "")
        // A flattened listing can hold deeper shared items; only siblings count.
        return get(folder)?.let { l -> MediaTitles.artwork(e.name, l.filter { it.parent == folder }) }
    }

    /** A series' poster and backdrop: poster.png, fanart.jpg and the like in its folder. */
    suspend fun seriesArt(s: Series): MediaTitles.Artwork? =
        get(s.folder)?.let { l -> MediaTitles.artwork("", l.filter { it.parent == s.folder }) }
}

private val Palette = listOf(Tw.brand600, Tw.sky700, Tw.emerald600, Tw.rose600, Tw.amber700, Tw.violet600, Tw.teal500, Tw.fuchsia600)

/** The tile colour when there's no picture: the same title always gets the same colour. */
internal fun tileColor(title: String): Color = Palette[Math.floorMod(title.hashCode(), Palette.size)]

internal fun kindIcon(k: DriveKind): ImageVector = when (k) {
    DriveKind.FOLDER -> Lucide.Folder
    DriveKind.IMAGE -> Lucide.Image
    DriveKind.VIDEO -> Lucide.Film
    DriveKind.AUDIO -> Lucide.Music
    DriveKind.PDF, DriveKind.TEXT -> Lucide.FileText
    DriveKind.OTHER -> Lucide.File
}

/** A coloured stand-in for a missing poster or cover: the kind's icon and the cleaned title. */
@Composable
internal fun TitleTile(title: String, kind: DriveKind, modifier: Modifier = Modifier, big: Boolean = false) {
    val c = tileColor(title)
    Box(modifier.background(Brush.linearGradient(listOf(c, c.copy(alpha = 0.55f).compositeOver(Color.Black)))), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(12.dp)) {
            SIcon(kindIcon(kind), if (big) 64.dp else 28.dp, Color.White.copy(alpha = 0.7f))
            Text(title, color = Color.White, fontSize = if (big) 26.sp else 15.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** A thin progress line, as under a part-watched card or in the players. */
@Composable
internal fun ProgressLine(fraction: Float, modifier: Modifier = Modifier, height: Dp = 6.dp, fill: Color = Tw.sky500) {
    Box(modifier.fillMaxWidth().height(height).clip(CircleShape).background(Color.White.copy(alpha = 0.25f))) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(height).background(fill))
    }
}

/**
 * A video's poster from its folder (poster.png, "Movie-poster.jpg"), else the 320 px thumbnail,
 * while the card is on screen. Thumbnails stay out of the shared cache so a long row holds only
 * what's visible; posters go in it, as one poster.png often serves a whole folder. Null while
 * loading, and for files with none (the hub has no ffmpeg).
 */
@Composable
internal fun rememberThumb(repo: HomeRepository, folders: TvFolders, e: DriveEntry): Bitmap? {
    if (e.kind != DriveKind.VIDEO && e.kind != DriveKind.IMAGE && e.kind != DriveKind.AUDIO) return null
    val bmp by produceState<Bitmap?>(null, e.path) {
        val token = repo.client.token
        val poster = if (e.kind == DriveKind.VIDEO) folders.art(e)?.poster else null
        value = poster?.let { DriveMedia.bitmap(repo.drive.fileUrl(it.path), token, 480, cache = true) }
            ?: DriveMedia.bitmap(repo.drive.thumbUrl(e.path), token, 320, cache = false)
    }
    return bmp
}

/** One card: a picture (or a coloured tile) that grows on focus, with the cleaned title below. */
@Composable
internal fun TvCard(
    repo: HomeRepository,
    folders: TvFolders,
    e: DriveEntry,
    width: Dp,
    modifier: Modifier = Modifier,
    progress: Float? = null,
    onFocus: () -> Unit = {},
    onClick: () -> Unit,
) {
    val sk = LocalSleek.current
    val title = MediaTitles.cleanTitle(e.name)
    val bmp = rememberThumb(repo, folders, e)
    Column(modifier.width(width), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(if (e.kind == DriveKind.AUDIO) 1f else 16f / 9f)
                .onFocusChanged { if (it.isFocused) onFocus() }
                .pressable(onClick = onClick).clip(RoundedXl),
        ) {
            if (bmp != null) Image(bmp.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            else TitleTile(title, e.kind, Modifier.fillMaxSize())
            progress?.let { ProgressLine(it, Modifier.align(Alignment.BottomCenter).padding(8.dp), 4.dp) }
        }
        Text(title, fontSize = 16.sp, fontWeight = FontWeight.Medium, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

internal fun cardWidth(kind: DriveKind): Dp = if (kind == DriveKind.AUDIO) 150.dp else 220.dp

/**
 * A labelled row of cards scrolling sideways; only the cards on screen are composed. Up and down
 * come back to the card last focused here; [restore] focuses a card again after the player.
 * [edge] is the space at the sides when the row runs to the edges of the screen.
 */
@Composable
internal fun TvRow(
    repo: HomeRepository,
    folders: TvFolders,
    row: TvRowData,
    firstCard: FocusRequester?,
    restore: TvRestore?,
    progress: (DriveEntry) -> Float? = { null },
    seriesProgress: (Series) -> SeriesProgress? = { null },
    edge: Dp = 0.dp,
    onFocus: (DriveCard) -> Unit = {},
    onSeries: (Series) -> Unit = {},
    onOpen: (DriveEntry) -> Unit,
) {
    val state = rememberLazyListState()
    val again = remember { FocusRequester() }
    val mine = restore?.takeIf { it.row == row.key }
    LaunchedEffect(mine) {
        val i = mine?.let { r -> row.paths.indexOf(r.path) } ?: return@LaunchedEffect
        if (i < 0) return@LaunchedEffect
        if (state.layoutInfo.visibleItemsInfo.none { it.index == i }) state.scrollToItem(i)
        withFrameNanos { }
        runCatching { again.requestFocus() }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(row.label, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = LocalSleek.current.title, modifier = Modifier.padding(horizontal = edge))
        // Room either side for the focus growth and ring.
        LazyRow(
            Modifier.focusRestorer().focusGroup(), state = state,
            horizontalArrangement = Arrangement.spacedBy(18.dp), contentPadding = PaddingValues(horizontal = edge + 8.dp, vertical = 8.dp),
        ) {
            fun focus(i: Int, path: String): Modifier {
                var m: Modifier = Modifier
                if (i == 0 && firstCard != null) m = m.focusRequester(firstCard)
                if (path == mine?.path) m = m.focusRequester(again)
                return m
            }
            itemsIndexed(row.cards, key = { _, c -> if (c is DriveCard.Show) "series/${c.id}" else c.id }) { i, c ->
                when (c) {
                    is DriveCard.File -> TvCard(repo, folders, c.entry, cardWidth(c.entry.kind), focus(i, c.id), progress(c.entry), { onFocus(c) }) { onOpen(c.entry) }
                    is DriveCard.Show -> SeriesCard(repo, folders, c.series, focus(i, c.id), seriesProgress(c.series), { onFocus(c) }) { onSeries(c.series) }
                }
            }
        }
    }
}

/**
 * A [TvRow]'s label (20 sp) and card title (16 sp), one 24 sp line each. Larger system text grows a line
 * with its font, and big sizes less than small ones, so each is worked out from its font size.
 */
internal fun Density.rowTextHeight(): Dp = 20.sp.toDp() * 1.2f + 16.sp.toDp() * 1.5f

/** How tall a [TvRow] of videos is: its text, a card, 10 dp under the label, 8 dp above and below the cards and 8 dp over the card's title. */
@Composable
internal fun videoRowHeight(): Dp = LocalDensity.current.rowTextHeight() + cardWidth(DriveKind.VIDEO) * 9 / 16 + 34.dp

/** After the player closes: bring the row holding the card into view (its row focuses it), or the first card if it has gone. */
@Composable
internal fun RestoreFocus(restore: TvRestore?, rows: List<TvRowData>, column: LazyListState, firstCard: FocusRequester) {
    LaunchedEffect(restore) {
        val r = restore ?: return@LaunchedEffect
        val at = rows.indexOfFirst { row -> row.key == r.row && r.path in row.paths }
        val target = if (at < 0) 0 else at
        if (column.layoutInfo.visibleItemsInfo.none { it.index == target }) column.scrollToItem(target)
        if (at >= 0) return@LaunchedEffect
        withFrameNanos { }
        runCatching { firstCard.requestFocus() }
    }
}

/** Library: one row per type across the whole house drive. Empty rows are left out. */
@Composable
internal fun TvLibrary(
    repo: HomeRepository,
    folders: TvFolders,
    rows: List<TvRowData>,
    firstCard: FocusRequester,
    restore: TvRestore?,
    onSeries: (Series, TvRowData) -> Unit,
    onOpen: (DriveEntry, TvRowData) -> Unit,
) {
    val shown = rows.filterNot { it.isEmpty }
    if (shown.isEmpty()) {
        Text("Nothing here yet", fontSize = 18.sp, color = LocalSleek.current.muted, modifier = Modifier.padding(vertical = 40.dp))
        return
    }
    val column = rememberLazyListState()
    RestoreFocus(restore, shown, column, firstCard)
    LazyColumn(Modifier.fillMaxSize(), state = column, verticalArrangement = Arrangement.spacedBy(20.dp), contentPadding = PaddingValues(bottom = 48.dp)) {
        items(shown, key = { it.key }) { row ->
            TvRow(repo, folders, row, if (row === shown.first()) firstCard else null, restore, onSeries = { onSeries(it, row) }) { onOpen(it, row) }
        }
    }
}
