package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.CardWords
import com.chandrabindu.home.data.DriveAt
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveLibrary
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.DriveRow
import com.chandrabindu.home.data.DriveSearch
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Places
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesProgress
import com.chandrabindu.home.data.TvKeys
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.focusRing
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.delay

/** Where rows and pages start: clear of the menu. */
internal val DriveLeft = 100.dp

/** How tall a row on Home is: its name, a standing poster and room for the focus growth and ring. */
internal val RowPage = 244.dp

/** How much of the next row shows below: its name. */
internal val RowNext = 24.dp
private val RowPad = 8.dp
private val RowLabel = 28.dp

// region Places, folders and pictures

/** Where this person left the films, episodes and series on this TV. */
internal fun readPlaces(context: Context, repo: HomeRepository): Places {
    fun of(prefs: String) = Resume.of(context.getSharedPreferences(prefs, Context.MODE_PRIVATE).all, repo.current.hubId, repo.current.session?.username)
    return Places(of(Resume.PREFS), of(SeriesProgress.PREFS))
}

/** Null for a moment: read once shown, so what a player saves as it closes is in. */
@Composable
internal fun rememberPlaces(repo: HomeRepository): Places? {
    val context = LocalContext.current
    val places by produceState<Places?>(null) { value = readPlaces(context, repo) }
    return places
}

/**
 * Folder listings for subtitle files and the pictures of videos the library doesn't list, each folder listed at most
 * once while Drive is open and only when something from it is on screen. Used from the main thread only.
 */
internal class TvFolders(private val repo: HomeRepository, private val scope: CoroutineScope) {
    private val lists = HashMap<String, Deferred<List<DriveEntry>?>>()

    suspend fun get(folder: String): List<DriveEntry>? {
        val d = lists.getOrPut(folder) { scope.async { try { repo.drive.list("shared", folder).entries } catch (_: DriveException) { null } } }
        return d.await().also { if (it == null) lists.remove(folder) } // a failed listing is tried again next time
    }

    /** The poster and backdrop beside a video, or in a series' folder. */
    suspend fun art(card: DriveCard): Art {
        val folder = card.series?.folder ?: card.entry.parent
        // A flattened listing can hold deeper shared items; only siblings count.
        val found = get(folder)?.let { l -> MediaTitles.artwork(if (card.series != null) "" else card.entry.name, l.filter { it.parent == folder }) }
        return Art(found?.poster?.path, found?.backdrop?.path)
    }
}

/** The paths of a card's own pictures. */
internal data class Art(val poster: String?, val backdrop: String?)

/** The library names a card's pictures; a video it doesn't list may have its own beside it. */
internal suspend fun artOf(folders: TvFolders, card: DriveCard): Art = knownArt(card) ?: folders.art(card)

private fun knownArt(card: DriveCard): Art? {
    val poster = if (card.series != null) card.series.poster else card.entry.poster
    val backdrop = if (card.series != null) card.series.backdrop else card.entry.backdrop
    return if (card.wanted || card.entry.kind != DriveKind.VIDEO || poster != null || backdrop != null) Art(poster, backdrop ?: poster) else null
}

/** A picture to try, and whether it is the card's poster: that one says what the card is. */
private data class Pic(val url: String, val poster: Boolean)

/**
 * A card's pictures, best first: a poster when it stands [tall]; lying down, an episode's own frame or the wide picture.
 * Each is the hub's small copy, then the file itself. A frame of a video, or a song's cover, is a thumbnail too.
 */
private fun pictures(repo: HomeRepository, card: DriveCard, tall: Boolean, art: Art): List<Pic> {
    if (card.wanted) return emptyList()
    val path = if (tall) art.poster else art.backdrop
    val own = path?.let { p -> listOfNotNull(repo.drive.thumbUrl(p), repo.drive.fileUrl(p)).map { Pic(it, p == art.poster) } }.orEmpty()
    val frame = if (card.entry.kind == DriveKind.TEXT || card.entry.kind == DriveKind.PDF) emptyList() else listOfNotNull(repo.drive.thumbUrl(card.entry.path)).map { Pic(it, false) }
    return if (card.episode != null) frame + own else own + frame
}

private val Palette = listOf(Tw.brand600, Tw.sky700, Tw.emerald600, Tw.rose600, Tw.amber700, Tw.violet600, Tw.teal500, Tw.fuchsia600)

/** The tile colour when there's no picture: the same title always gets the same colour. */
internal fun tileColor(title: String): Color = Palette[Math.floorMod(title.hashCode(), Palette.size)]

private fun kindIcon(k: DriveKind): ImageVector = when (k) {
    DriveKind.FOLDER -> Lucide.Folder
    DriveKind.IMAGE -> Lucide.Image
    DriveKind.VIDEO -> Lucide.Film
    DriveKind.AUDIO -> Lucide.Music
    DriveKind.PDF, DriveKind.TEXT -> Lucide.FileText
    DriveKind.OTHER -> Lucide.File
}

/** A coloured stand-in for a missing cover: the kind's icon and the title. */
@Composable
internal fun TitleTile(title: String, kind: DriveKind, modifier: Modifier = Modifier) {
    val c = tileColor(title)
    Box(modifier.background(Brush.linearGradient(listOf(c, c.copy(alpha = 0.55f).compositeOver(Color.Black)))), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(12.dp)) {
            SIcon(kindIcon(kind), 64.dp, Color.White.copy(alpha = 0.7f))
            Text(title, color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** A thin progress line, as on a part-watched card or in the players. */
@Composable
internal fun ProgressLine(fraction: Float, modifier: Modifier = Modifier, height: Dp = 6.dp, fill: Color = Tw.sky500) {
    Box(modifier.fillMaxWidth().height(height).clip(CircleShape).background(Color.White.copy(alpha = 0.25f))) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(height).background(fill))
    }
}

// endregion

// region Focus

/** A focus group nothing leaves towards [sides]: there is only the menu that way, or a row that isn't on screen. */
internal fun Modifier.trapFocus(sides: Set<FocusDirection>) =
    focusProperties { onExit = { if (requestedFocusDirection in sides) cancelFocusChange() } }.focusGroup()

/** A focus stop with the ring. Select counts on its release; holding it, or the Menu key, calls [onHold] and the release then does nothing. */
@Composable
internal fun TvPress(
    label: String, radius: Dp, modifier: Modifier = Modifier, grow: Float = 1f, onHold: (() -> Unit)? = null, onFocus: () -> Unit = {},
    onClick: () -> Unit, content: @Composable BoxScope.(Boolean) -> Unit,
) {
    val source = remember { MutableInteractionSource() }
    val on by source.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (on) grow else 1f, label = "focus")
    val select = remember { TvKeys.Select() }
    Box(
        modifier.onFocusChanged { if (it.isFocused) onFocus() }
            .onPreviewKeyEvent { e ->
                val down = e.type == KeyEventType.KeyDown
                when {
                    e.isSelect() -> {
                        when (if (down) select.down(e.repeat()) else select.up()) {
                            TvKeys.Act.CLICK -> onClick()
                            TvKeys.Act.MENU -> onHold?.invoke()
                            TvKeys.Act.NONE -> Unit
                        }
                        true
                    }
                    e.key == Key.Menu && onHold != null -> { if (down && e.repeat() == 0) onHold(); true }
                    else -> false
                }
            }
            .clickable(source, null, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
    ) {
        // Inside the focus stop: a list scrolls by its size, which has to stay the same as it grows.
        Box(Modifier.scale(scale).focusRing(on, radius)) { content(on) }
    }
}

/** Keeps the focused card at a set place as it moves: [at] is how far from the start of the list that is, given the list's size. */
@OptIn(ExperimentalFoundationApi::class)
internal class FocusAt(private val at: (Float) -> Float) : BringIntoViewSpec {
    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float) = offset - at(containerSize)
}

/** Along a row the focused card sits 30 % in, clear of the menu and the screen's edges. */
private val AlongRow = FocusAt { it * 0.3f }

// endregion

/** One card: a standing poster, or a lying picture with its words [under] it. */
@Composable
internal fun TvCard(
    repo: HomeRepository,
    folders: TvFolders,
    card: DriveCard,
    width: Dp,
    height: Dp,
    modifier: Modifier = Modifier,
    /** Under the picture, with the title. A standing poster has neither. */
    under: String? = null,
    /** 0 to 1: a thin line along the bottom of a part-watched card. */
    progress: Float? = null,
    onFocus: () -> Unit = {},
    onHold: () -> Unit,
    onClick: () -> Unit,
) {
    val sk = LocalSleek.current
    val tall = height > width
    val kind = card.entry.kind
    val art by produceState(knownArt(card), card) { value = artOf(folders, card) }
    val pics = remember(card, art) { art?.let { pictures(repo, card, tall, it) } }
    // The one being loaded or shown. Past the last one, the coloured tile stays (404 when the hub has no ffmpeg).
    var at by remember(pics) { mutableIntStateOf(0) }
    var bmp by remember(pics) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(pics) {
        val token = repo.client.token
        while (pics != null && at < pics.size) {
            bmp = DriveMedia.bitmap(pics[at].url, token, 480)
            if (bmp != null) break
            at++
        }
    }
    val pic = pics?.getOrNull(at)
    // A frame of the film, or a plain tile, doesn't say what it is; a poster does.
    val named = when (kind) {
        DriveKind.VIDEO -> tall && pics != null && pic?.poster != true
        DriveKind.IMAGE -> false
        DriveKind.AUDIO -> pic == null
        else -> true
    }
    Column(modifier.width(width)) {
        TvPress(if (under.isNullOrEmpty()) card.title else "${card.title}. $under", 10.dp, grow = 1.05f, onHold = onHold, onFocus = onFocus, onClick = onClick) {
            Box(Modifier.size(width, height).clip(RoundedCornerShape(10.dp)).background(tileColor(card.title))) {
                if (pic == null) SIcon(if (card.series != null && card.episode == null) Lucide.Tv else kindIcon(kind), 28.dp, Color.White.copy(alpha = 0.7f), Modifier.align(Alignment.Center).padding(bottom = 24.dp).size(28.dp))
                bmp?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
                if (named) {
                    Text(
                        card.title, color = Color.White, fontSize = 15.sp, lineHeight = 18.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(if (bmp != null) Color(0xB8050509) else Color.Transparent).padding(start = 8.dp, end = 8.dp, top = 6.dp, bottom = 10.dp),
                    )
                }
                progress?.let { ProgressLine(it, Modifier.align(Alignment.BottomCenter).padding(start = 8.dp, end = 8.dp, bottom = 7.dp), 4.dp, Accent) }
            }
        }
        if (under != null) {
            Text(card.title, fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
            Text(under, fontSize = 14.sp, lineHeight = 18.sp, color = sk.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

// region Home's rows

/** The card focused last: its row and where in it, for when the rows change under it. */
private class Spot(val row: String, val r: Int, val id: String, val i: Int)

/** Home's rows of cards. Exactly one whole row shows at a time, always in the same place, with the next one's name below it. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun TvRows(
    repo: HomeRepository,
    folders: TvFolders,
    rows: List<DriveRow>,
    places: Places,
    restore: DriveAt?,
    onFocus: (DriveCard, DriveRow) -> Unit,
    onHold: (DriveCard) -> Unit,
    onOpen: (DriveCard, DriveRow) -> Unit,
) {
    // The card to focus. Dropped after a second, so a card scrolled back into view later never grabs focus.
    var want by remember { mutableStateOf(DriveLibrary.pickIn(rows, restore)?.let { (row, card) -> DriveAt(row.key, card.id) }) }
    var active by remember { mutableStateOf(want?.row) }
    val spot = remember { arrayOfNulls<Spot>(1) }
    val column = rememberLazyListState(rows.indexOfFirst { it.key == want?.row }.coerceAtLeast(0))
    // A dislike can take the focused card away: its neighbour gets the focus.
    LaunchedEffect(rows) {
        val now = spot[0] ?: return@LaunchedEffect
        val same = rows.firstOrNull { it.key == now.row }
        if (same?.cards?.any { it.id == now.id } == true || rows.isEmpty()) return@LaunchedEffect
        val row = same ?: rows[now.r.coerceAtMost(rows.lastIndex)]
        want = DriveAt(row.key, row.cards[now.i.coerceAtMost(row.cards.lastIndex)].id)
    }
    LaunchedEffect(want) {
        val r = rows.indexOfFirst { it.key == want?.row }
        if (r < 0) return@LaunchedEffect
        if (column.firstVisibleItemIndex != r) column.scrollToItem(r)
        delay(1_000)
        want = null
    }
    val rowTop = with(LocalDensity.current) { (RowLabel + RowPad).toPx() }
    CompositionLocalProvider(LocalBringIntoViewSpec provides remember(rowTop) { FocusAt { rowTop } }) {
        LazyColumn(
            Modifier.fillMaxWidth().height(RowPage + RowNext).trapFocus(setOf(FocusDirection.Up, FocusDirection.Down)).focusRestorer().focusGroup(),
            state = column, contentPadding = PaddingValues(bottom = RowNext),
        ) {
            itemsIndexed(rows, key = { _, row -> row.key }) { r, row ->
                CompositionLocalProvider(LocalBringIntoViewSpec provides AlongRow) {
                    TvRow(repo, folders, row, places, row.key == active, want?.takeIf { it.row == row.key }?.id, onHold, { onOpen(it, row) }) { card, i ->
                        spot[0] = Spot(row.key, r, card.id, i)
                        active = row.key
                        onFocus(card, row)
                    }
                }
            }
        }
    }
}

@Composable
private fun TvRow(
    repo: HomeRepository, folders: TvFolders, row: DriveRow, places: Places, active: Boolean, want: String?,
    onHold: (DriveCard) -> Unit, onOpen: (DriveCard) -> Unit, onFocus: (DriveCard, Int) -> Unit,
) {
    val at = row.cards.indexOfFirst { it.id == want }
    val state = rememberLazyListState(at.coerceAtLeast(0))
    val again = remember { FocusRequester() }
    val first = remember { FocusRequester() }
    LaunchedEffect(want) {
        if (at < 0) return@LaunchedEffect
        if (state.layoutInfo.visibleItemsInfo.none { it.index == at }) state.scrollToItem(at)
        withFrameNanos { }
        runCatching { again.requestFocus() }
    }
    // Continue watching lies down, as it shows how far in you are; every other row stands.
    val lying = row.key == "continue"
    Column(Modifier.height(RowPage).alpha(if (active) 1f else 0.55f)) {
        Text(row.label, fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, color = LocalSleek.current.title, maxLines = 1, modifier = Modifier.height(RowLabel).padding(start = DriveLeft))
        // Up and Down come back to the card last focused in the row.
        LazyRow(
            Modifier.trapFocus(setOf(FocusDirection.Right)).focusRestorer(first).focusGroup(), state = state,
            horizontalArrangement = Arrangement.spacedBy(16.dp), contentPadding = PaddingValues(start = DriveLeft, end = SafeX, top = RowPad, bottom = RowPad),
        ) {
            itemsIndexed(row.cards, key = { _, c -> c.id }) { i, c ->
                val d = remember(c, places) { CardWords.of(c, places) }
                TvCard(
                    repo, folders, c, if (lying) 212.dp else 120.dp, if (lying) 119.dp else 180.dp,
                    Modifier.then(if (i == 0) Modifier.focusRequester(first) else Modifier).then(if (i == at) Modifier.focusRequester(again) else Modifier),
                    under = if (lying) d.under else null, progress = d.progress, onFocus = { onFocus(c, i) }, onHold = { onHold(c) },
                ) { onOpen(c) }
            }
        }
    }
}

// endregion

// region Pages and search

/** How a page's cards lie. [words]: the title and a line under each card. */
internal data class Shape(val columns: Int, val width: Dp, val height: Dp, val gap: Dp, val words: Boolean = false) {
    companion object {
        val Posters = Shape(6, 120.dp, 180.dp, 20.dp)
        val Pictures = Shape(4, 188.dp, 114.dp, 20.dp)
        /** A frame says nothing about whose video it is, so the name is under it. */
        val Frames = Pictures.copy(words = true)
        val Covers = Shape(5, 144.dp, 144.dp, 22.dp, words = true)
        val Found = Shape(3, 164.dp, 92.dp, 18.dp, words = true)
    }
}

private val GridPad = 12.dp
private val GridWords = 46.dp

/** [start] is the card that takes the focus as the page shows; null leaves the focus alone. [above] rows stay above the focused one. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TvGrid(
    repo: HomeRepository, folders: TvFolders, cards: List<DriveCard>, shape: Shape, places: Places, start: String?, above: Int,
    onFocus: (DriveCard) -> Unit = {}, onHold: (DriveCard) -> Unit, onOpen: (DriveCard) -> Unit,
) {
    val rows = remember(cards) { cards.chunked(shape.columns) }
    val step = shape.height + shape.gap + if (shape.words) GridWords else 0.dp
    val target = remember { start?.let { s -> (cards.firstOrNull { it.id == s } ?: cards.firstOrNull())?.id } }
    val again = remember { FocusRequester() }
    val state = rememberLazyListState((cards.indexOfFirst { it.id == target }.coerceAtLeast(0) / shape.columns - above).coerceAtLeast(0))
    LaunchedEffect(Unit) {
        if (target == null) return@LaunchedEffect
        withFrameNanos { }
        runCatching { again.requestFocus() }
    }
    val top = with(LocalDensity.current) { (GridPad + step * above).toPx() }
    CompositionLocalProvider(LocalBringIntoViewSpec provides remember(top) { FocusAt { top } }) {
        LazyColumn(
            Modifier.fillMaxSize().trapFocus(setOf(FocusDirection.Up, FocusDirection.Down, FocusDirection.Right)).focusRestorer().focusGroup(),
            state = state, contentPadding = PaddingValues(start = GridPad, top = GridPad, bottom = 48.dp),
        ) {
            itemsIndexed(rows, key = { _, row -> row.first().id }) { _, row ->
                Row(Modifier.height(step), horizontalArrangement = Arrangement.spacedBy(shape.gap)) {
                    for (c in row) key(c.id) {
                        val d = remember(c, places) { CardWords.of(c, places) }
                        TvCard(
                            repo, folders, c, shape.width, shape.height, if (c.id == target) Modifier.focusRequester(again) else Modifier,
                            under = if (shape.words) d.under else null, progress = d.progress, onFocus = { onFocus(c) }, onHold = { onHold(c) },
                        ) { onOpen(c) }
                    }
                }
            }
        }
    }
}

/** A page of the menu: its name, how many there are, and the grid. With [told], the focused film or series is described at the foot. */
@Composable
internal fun TvGridPage(
    repo: HomeRepository, folders: TvFolders, title: String, count: String, told: Boolean, cards: List<DriveCard>, shape: Shape, places: Places, start: String?,
    onHold: (DriveCard) -> Unit, onOpen: (DriveCard) -> Unit,
) {
    val sk = LocalSleek.current
    var focused by remember { mutableStateOf(cards.firstOrNull { it.id == start } ?: cards.firstOrNull()) }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.height(72.dp).padding(start = DriveLeft, top = 31.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(title, fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, color = sk.title, modifier = Modifier.alignByBaseline())
            Text(count, fontSize = 17.sp, color = sk.muted, modifier = Modifier.alignByBaseline())
        }
        Box(Modifier.weight(1f).padding(start = DriveLeft - GridPad)) {
            TvGrid(repo, folders, cards, shape, places, start ?: cards.firstOrNull()?.id, if (told) 0 else 1, { focused = it }, onHold, onOpen)
        }
        focused?.takeIf { told }?.let { c ->
            val d = CardWords.of(c, places)
            Row(
                Modifier.fillMaxWidth().padding(start = DriveLeft, end = SafeX).height(116.dp)
                    .drawBehind { drawLine(Color.White.copy(alpha = 0.14f), Offset.Zero, Offset(size.width, 0f), 1.dp.toPx()) }.padding(top = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(28.dp),
            ) {
                Column(Modifier.width(250.dp)) {
                    Text(d.title, color = Color.White, fontSize = 20.sp, lineHeight = 24.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(d.info, color = Tw.slate400, fontSize = 15.sp, lineHeight = 22.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Text(d.about.orEmpty(), color = Tw.slate200, fontSize = 17.sp, lineHeight = 23.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            }
        }
    }
}

/** Search: a keyboard on the left, what it finds so far on the right. All of it is looked up on the TV. */
@Composable
internal fun TvSearch(
    repo: HomeRepository, folders: TvFolders, q: String, onQ: (String) -> Unit, library: DriveLibrary, other: List<DriveEntry>, places: Places, start: String?,
    onHold: (DriveCard) -> Unit, onOpen: (DriveCard, List<DriveCard>) -> Unit,
) {
    val cards = remember(q, library, other) { library.find(q, other) }
    // Only as the page shows: typing afterwards keeps the focus on the keyboard.
    var from by remember { mutableStateOf(start) }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        if (start != null) return@LaunchedEffect
        withFrameNanos { }
        runCatching { first.requestFocus() }
    }
    @Composable
    fun letter(k: String) = TvPress(k, 10.dp, if (k == "a") Modifier.focusRequester(first) else Modifier, grow = 1.05f, onClick = { from = null; onQ(DriveSearch.typed(q, k)) }) {
        Box(Modifier.size(if (k.length > 1) 82.dp else 38.dp, 38.dp).clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.08f)), contentAlignment = Alignment.Center) {
            Text(k, color = Color.White, fontSize = if (k.length > 1) 16.sp else 19.sp, fontWeight = FontWeight.Medium)
        }
    }
    Row(Modifier.fillMaxSize()) {
        Column(Modifier.padding(start = DriveLeft, top = 31.dp).width(272.dp)) {
            Text("Search", color = Color.White, fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold)
            Text(
                q.ifEmpty { "Title, genre or year" }, color = if (q.isEmpty()) Tw.slate400 else Color.White, fontSize = 22.sp, lineHeight = 30.sp, maxLines = 1, overflow = TextOverflow.StartEllipsis,
                modifier = Modifier.padding(top = 16.dp).width(258.dp)
                    .drawBehind { drawLine(Color.White.copy(alpha = 0.3f), Offset(0f, size.height), Offset(size.width, size.height), 2.dp.toPx()) }.padding(bottom = 6.dp),
            )
            Column(Modifier.padding(top = 18.dp).trapFocus(setOf(FocusDirection.Up, FocusDirection.Down)).focusRestorer(first).focusGroup(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (row in DriveSearch.KEYS) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { for (k in row) letter(k) }
            }
        }
        Box(Modifier.weight(1f).padding(top = 84.dp)) {
            if (cards.isEmpty()) Text("Nothing on the drive matches that", color = Tw.slate400, fontSize = 19.sp, modifier = Modifier.padding(start = 12.dp, top = 12.dp))
            else key(q) { TvGrid(repo, folders, cards, Shape.Found, places, from, 1, onHold = onHold) { onOpen(it, cards) } }
        }
    }
}

// endregion
