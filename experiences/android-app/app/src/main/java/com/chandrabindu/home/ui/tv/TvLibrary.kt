package com.chandrabindu.home.ui.tv

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.ExperimentalFoundationApi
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Act
import com.chandrabindu.home.data.CardWords
import com.chandrabindu.home.data.DriveAt
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveLibrary
import com.chandrabindu.home.data.DriveRow
import com.chandrabindu.home.data.DriveSearch
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Places
import com.chandrabindu.home.data.TvKeys
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.focusRing
import com.chandrabindu.home.ui.theatre.CardPicture
import com.chandrabindu.home.ui.theatre.DriveFolders
import com.chandrabindu.home.ui.theatre.isSelect
import com.chandrabindu.home.ui.theatre.repeat
import kotlinx.coroutines.delay

/** Where rows and pages start: clear of the menu. */
internal val DriveLeft = 100.dp

/** How tall a row on Home is: its name, a standing poster and room for the focus growth and ring. */
internal val RowPage = 244.dp

/** How much of the next row shows below: its name. */
internal val RowNext = 24.dp
private val RowPad = 8.dp
private val RowLabel = 28.dp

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
    folders: DriveFolders,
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
    Column(modifier.width(width)) {
        TvPress(if (under.isNullOrEmpty()) card.title else "${card.title}. $under", 10.dp, grow = 1.05f, onHold = onHold, onFocus = onFocus, onClick = onClick) {
            CardPicture(repo, folders, card, height > width, progress, Modifier.size(width, height))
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
    folders: DriveFolders,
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
    // A dislike, or Remove from Continue watching, can take the focused card or its whole row away: its neighbour gets the focus.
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
    repo: HomeRepository, folders: DriveFolders, row: DriveRow, places: Places, active: Boolean, want: String?,
    onHold: (DriveCard) -> Unit, onOpen: (DriveCard) -> Unit, onFocus: (DriveCard, Int) -> Unit,
) {
    val at = row.cards.indexOfFirst { it.id == want }
    val state = rememberLazyListState(at.coerceAtLeast(0))
    val again = remember { FocusRequester() }
    // The card last focused here, for coming back from the menu: Back jumps there without the row noting where it was.
    var spot by remember { mutableIntStateOf(0) }
    val last = remember { FocusRequester() }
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
            Modifier.trapFocus(setOf(FocusDirection.Right)).focusRestorer(last).focusGroup(), state = state,
            horizontalArrangement = Arrangement.spacedBy(16.dp), contentPadding = PaddingValues(start = DriveLeft, end = SafeX, top = RowPad, bottom = RowPad),
        ) {
            itemsIndexed(row.cards, key = { _, c -> c.id }) { i, c ->
                val d = remember(c, places) { CardWords.of(c, places) }
                TvCard(
                    repo, folders, c, if (lying) 212.dp else 120.dp, if (lying) 119.dp else 180.dp,
                    Modifier.then(if (i == spot.coerceAtMost(row.cards.lastIndex)) Modifier.focusRequester(last) else Modifier).then(if (i == at) Modifier.focusRequester(again) else Modifier),
                    under = if (lying) d.under else null, progress = d.progress, onFocus = { spot = i; onFocus(c, i) }, onHold = { onHold(c) },
                ) { onOpen(c) }
            }
        }
    }
}

// endregion

// region Search

// What search found: cards lying down, with the title and a line under each.
private const val GridColumns = 3
private val GridCardW = 164.dp
private val GridCardH = 92.dp
private val GridGap = 18.dp
private val GridPad = 12.dp
private val GridWords = 46.dp

/** [start] is the card that takes the focus as the page shows; null leaves the focus alone. [above] rows stay above the focused one. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TvGrid(
    repo: HomeRepository, folders: DriveFolders, cards: List<DriveCard>, places: Places, start: String?, above: Int,
    onHold: (DriveCard) -> Unit, onOpen: (DriveCard) -> Unit,
) {
    val rows = remember(cards) { cards.chunked(GridColumns) }
    val step = GridCardH + GridGap + GridWords
    val target = remember { start?.let { s -> (cards.firstOrNull { it.id == s } ?: cards.firstOrNull())?.id } }
    val again = remember { FocusRequester() }
    val state = rememberLazyListState((cards.indexOfFirst { it.id == target }.coerceAtLeast(0) / GridColumns - above).coerceAtLeast(0))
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
                Row(Modifier.height(step), horizontalArrangement = Arrangement.spacedBy(GridGap)) {
                    for (c in row) key(c.id) {
                        val d = remember(c, places) { CardWords.of(c, places) }
                        TvCard(
                            repo, folders, c, GridCardW, GridCardH, if (c.id == target) Modifier.focusRequester(again) else Modifier,
                            under = d.under, progress = d.progress, onHold = { onHold(c) },
                        ) { onOpen(c) }
                    }
                }
            }
        }
    }
}

/**
 * Search: a keyboard on the left, what it finds so far on the right. All of it is looked up on the TV; "Search with AI"
 * ([onAi]) asks the hub, which keeps what it finds, so the TV then finds it too.
 */
@Composable
internal fun TvSearch(
    repo: HomeRepository, folders: DriveFolders, q: String, onQ: (String) -> Unit, asking: Boolean, onAi: () -> Unit, library: DriveLibrary, places: Places, start: String?,
    onHold: (DriveCard) -> Unit, onOpen: (DriveCard, List<DriveCard>) -> Unit,
) {
    val cards = remember(q, library) { library.find(q) }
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
                // Here and not under the results: those can be twenty rows long.
                if (q.isNotBlank()) TvPress(if (asking) "Searching with AI" else "Search with AI", 10.dp, Modifier.padding(top = 4.dp), grow = 1.03f, onClick = { from = null; onAi() }) {
                    Row(
                        Modifier.size(258.dp, 44.dp).clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.08f)),
                        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (asking) Spinner(20.dp, Tw.amber300) else SIcon(Lucide.Sparkles, 20.dp, Tw.amber300)
                        Text(if (asking) "Searching…" else "Search with AI", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
        Box(Modifier.weight(1f).padding(top = 84.dp)) {
            if (cards.isEmpty()) Text("Nothing on the drive matches that", color = Tw.slate400, fontSize = 19.sp, modifier = Modifier.padding(start = 12.dp, top = 12.dp))
            else key(q) { TvGrid(repo, folders, cards, places, from, 1, onHold = onHold) { onOpen(it, cards) } }
        }
    }
}

// endregion
