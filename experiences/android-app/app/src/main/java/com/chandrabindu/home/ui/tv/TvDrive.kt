package com.chandrabindu.home.ui.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.chandrabindu.home.data.DriveAt
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveLibrary
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.TvSides
import com.chandrabindu.home.ui.sleek.DarkSleek
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.icon
import com.chandrabindu.home.ui.theatre.Backdrop
import com.chandrabindu.home.ui.theatre.CardMenu
import com.chandrabindu.home.ui.theatre.DriveBg
import com.chandrabindu.home.ui.theatre.NoDrive
import com.chandrabindu.home.ui.theatre.Over
import com.chandrabindu.home.ui.theatre.Page
import com.chandrabindu.home.ui.theatre.pagesOf
import com.chandrabindu.home.ui.theatre.rememberPlaces
import com.chandrabindu.home.ui.theatre.rememberTheatre

/**
 * Home Drive on the TV, full screen and for watching only: a menu at the left edge, and one page at a time beside it.
 * Back goes to Home, then to the menu, then [onExit] (the launcher). Always dark. [toHome] is the switch to Home Control.
 */
@Composable
fun TvDrive(repo: HomeRepository, toHome: () -> Unit, onExit: () -> Unit) {
    val lan by repo.lanBase.collectAsState()
    val t = rememberTheatre(repo)
    val folders = t.folders

    var page by remember { mutableStateOf(Page.HOME) }
    // A new visit composes the page again, so its first card takes the focus and the places are read again.
    var visit by remember { mutableIntStateOf(0) }
    // Bumped when something is forgotten: the places are read again on the same page, so the rows can move the focus to a neighbour.
    var forgot by remember { mutableIntStateOf(0) }
    var held by remember { mutableStateOf<DriveCard?>(null) }
    var restore by remember { mutableStateOf<DriveAt?>(null) }
    var hero by remember { mutableStateOf<DriveCard?>(null) }
    var homeAt by remember { mutableStateOf<DriveAt?>(null) }
    // The card in focus on a page with rows.
    var rowAt by remember { mutableStateOf<DriveAt?>(null) }
    var inMenu by remember { mutableStateOf(false) }
    val menu = remember { FocusRequester() }
    val beside = remember { FocusRequester() }

    fun show(p: Page) {
        page = p
        restore = if (p == Page.HOME) homeAt else null
        visit++
        if (p == Page.SEARCH) t.q = ""
    }
    // A player or a series hears Back itself.
    BackHandler(enabled = t.over == null) {
        // Nothing to move the focus to while the drive loads.
        when (if (t.drive == null) TvSides.DriveBack.TO_LAUNCHER else TvSides.driveBack(inMenu, page == Page.HOME)) {
            TvSides.DriveBack.TO_MENU -> runCatching { menu.requestFocus() }
            TvSides.DriveBack.TO_DRIVE_HOME -> show(Page.HOME)
            TvSides.DriveBack.TO_LAUNCHER -> onExit()
        }
    }

    // Back in the app after a while: something may have been watched on another device meanwhile.
    var away by remember { mutableStateOf(false) }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { away = true }
    LifecycleEventEffect(Lifecycle.Event.ON_START) {
        if (away && t.drive != null && page.hasRows && t.over == null && held == null && !inMenu) {
            restore = rowAt
            visit++
        }
        away = false
    }

    fun close(at: DriveAt) {
        restore = at
        t.over = null
        visit++
    }
    val hold = { c: DriveCard -> held = c }

    // Letters keep their own spacing, as in the player.
    CompositionLocalProvider(LocalSleek provides DarkSleek, LocalContentColor provides DarkSleek.text, LocalTextStyle provides LocalTextStyle.current.copy(letterSpacing = 0.sp)) {
        Box(Modifier.fillMaxSize().background(DriveBg)) {
            val d = t.drive
            when (val o = t.over) {
                is Over.Show -> return@Box TvSeriesScreen(repo, folders, o.series, o.playNow, t.taste.ratings, t::rate) { close(o.from) }
                is Over.Play -> return@Box TvPlayer(
                    repo, folders, o.entry, o.row, ratings = t.taste.ratings, onRate = t::rate,
                ) { last -> close(DriveAt(o.from.row, last.path)) }
                null -> Unit
            }
            if (d == null) return@Box NoDrive(t, lan, 18)
            if (page.hasRows && !d.homeEmpty) Backdrop(repo, folders, hero)
            Box(Modifier.fillMaxSize().focusRequester(beside).focusGroup()) {
                key(visit) {
                    rememberPlaces(repo, forgot)?.let { places ->
                        val key = page.name
                        when (page) {
                            Page.HOME, Page.FILMS, Page.SERIES -> {
                                val rowsOf = when (page) { Page.FILMS -> d::filmRows; Page.SERIES -> d::seriesRows; else -> d::homeRows }
                                TvTheatre(repo, folders, rowsOf, t.taste, places, restore, { hero = it }, { rowAt = it; if (page == Page.HOME) homeAt = it }, hold) { c, row -> t.open(c, row.cards, row.key) }
                            }
                            Page.SEARCH -> TvSearch(repo, folders, t.q, { t.q = it }, t.asking, t::askAi, d, places, restore?.id, hold) { c, cards -> t.open(c, cards, key) }
                        }
                    }
                }
            }
            TvMenu(repo, pagesOf(d), page, menu, beside, { inMenu = it }, ::show, toHome)
            // Nothing on Home to take the focus.
            if (d.homeEmpty) LaunchedEffect(visit) {
                withFrameNanos { }
                if (page == Page.HOME) runCatching { menu.requestFocus() }
            }
        }
        held?.let { c ->
            CardMenu(
                c, t.taste.ratings[c.id] ?: 0,
                onOpen = { held = null; t.open(c, listOf(c), if (page.hasRows) rowAt?.row.orEmpty() else page.name) },
                onRate = { held = null; t.rate(c.id, it) },
                onForget = { held = null; forgot++; t.forget(c) }.takeIf { remember(c) { DriveLibrary.isContinuing(c, repo.places.read()) } },
            ) { held = null }
        }
    }
}

/** Drive's menu at the left edge: icons that open into names while the focus is on them. [here] focuses the current page's name, [beside] the page. */
@Composable
private fun TvMenu(repo: HomeRepository, pages: List<Page>, page: Page, here: FocusRequester, beside: FocusRequester, onFocused: (Boolean) -> Unit, onPick: (Page) -> Unit, toHome: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    // Cards that scroll past the edge go dark under the icons.
    Box(Modifier.width(if (open) 420.dp else 110.dp).fillMaxHeight().background(MenuFade))
    Column(
        Modifier.width(if (open) 236.dp else 76.dp).fillMaxHeight()
            .onFocusChanged { open = it.hasFocus; onFocused(it.hasFocus) }
            // Left always lands on the page that is showing.
            .focusProperties { onEnter = { if (requestedFocusDirection == FocusDirection.Left) runCatching { here.requestFocus() } } }
            .trapFocus(setOf(FocusDirection.Up, FocusDirection.Down, FocusDirection.Left))
            // Said outright: the page's rows start behind the menu, so the focus search finds nothing to the right.
            .onPreviewKeyEvent { e ->
                (e.key == Key.DirectionRight).also { if (it && e.type == KeyEventType.KeyDown) runCatching { beside.requestFocus() } }
            }
            .padding(horizontal = 14.dp, vertical = SafeY),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Who is watching: a press goes back to "Who's watching?".
        val s by repo.state.collectAsState()
        val name = s.session?.label.orEmpty()
        TvPress("$name, switch user", 14.dp, Modifier.padding(bottom = 6.dp), onClick = { repo.switchUser() }) { on ->
            Row(
                Modifier.fillMaxWidth().height(48.dp).clip(RoundedCornerShape(14.dp)).background(if (on) Color.White else Color.Transparent).padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                TvAvatar(s.serverAddress, s.session?.avatar, name, 36.dp)
                if (open) Column {
                    Text(name, color = if (on) Tw.slate900 else Color.White, fontSize = 18.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("Switch user", color = if (on) Tw.slate900 else Color(0xFFA3AEBD), fontSize = 13.sp, lineHeight = 16.sp)
                }
            }
        }
        for (p in pages) MenuItem(p.label, p.icon, open, p == page, if (p == page) Modifier.focusRequester(here) else Modifier) { onPick(p) }
        Spacer(Modifier.weight(1f))
        MenuItem("Home Control", Lucide.Lightbulb, open, false, Modifier, toHome)
    }
}

@Composable
private fun MenuItem(label: String, icon: ImageVector, open: Boolean, here: Boolean, modifier: Modifier, onClick: () -> Unit) {
    TvPress(label, 14.dp, modifier, onClick = onClick) { on ->
        val color = if (on) Tw.slate900 else if (here) Color.White else Color(0xFFA3AEBD)
        Row(
            Modifier.fillMaxWidth().height(44.dp).clip(RoundedCornerShape(14.dp)).background(if (on) Color.White else if (here) Color.White.copy(alpha = 0.1f) else Color.Transparent).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            SIcon(icon, 24.dp, color)
            if (open) Text(label, color = color, fontSize = 18.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

