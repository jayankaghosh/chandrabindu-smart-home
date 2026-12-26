package com.chandrabindu.home.ui.theatre

import android.graphics.Bitmap
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.scale
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Tv
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.ModalCard
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.icon
import com.chandrabindu.home.ui.sleek.isTv
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.map

/** What Drive is painted on. */
internal val DriveBg = Color(0xFF0B0B0F)

/**
 * Folder listings for subtitle files and the pictures of videos the library doesn't list, each folder listed at most
 * once while Drive is open and only when something from it is on screen. Used from the main thread only.
 */
internal class DriveFolders(private val repo: HomeRepository, private val scope: CoroutineScope) {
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
internal suspend fun artOf(folders: DriveFolders, card: DriveCard): Art = knownArt(card) ?: folders.art(card)

private fun knownArt(card: DriveCard): Art? {
    val poster = if (card.series != null) card.series.poster else card.entry.poster
    val backdrop = if (card.series != null) card.series.backdrop else card.entry.backdrop
    return if (card.wanted || poster != null || backdrop != null) Art(poster, backdrop ?: poster) else null
}

/** A picture to try, and whether it is the card's poster: that one says what the card is. */
private data class Pic(val url: String, val poster: Boolean)

/**
 * A card's pictures, best first: a poster when it stands [tall]; lying down, an episode's own frame or the wide picture.
 * Each is the hub's small copy, then the file itself. A film's own frame is a thumbnail too.
 */
private fun pictures(repo: HomeRepository, card: DriveCard, tall: Boolean, art: Art): List<Pic> {
    if (card.wanted) return emptyList()
    val path = if (tall) art.poster else art.backdrop
    val own = path?.let { p -> listOfNotNull(repo.drive.thumbUrl(p), repo.drive.fileUrl(p)).map { Pic(it, p == art.poster) } }.orEmpty()
    val frame = listOfNotNull(repo.drive.thumbUrl(card.entry.path)).map { Pic(it, false) }
    return if (card.episode != null) frame + own else own + frame
}

private val Palette = listOf(Tw.brand600, Tw.sky700, Tw.emerald600, Tw.rose600, Tw.amber700, Tw.violet600, Tw.teal500, Tw.fuchsia600)

/** The tile colour when there's no picture: the same title always gets the same colour. */
internal fun tileColor(title: String): Color = Palette[Math.floorMod(title.hashCode(), Palette.size)]

/** A thin progress line, as on a part-watched card or in the players. */
@Composable
internal fun ProgressLine(fraction: Float, modifier: Modifier = Modifier, height: Dp = 6.dp, fill: Color = Tw.sky500) {
    Box(modifier.fillMaxWidth().height(height).clip(CircleShape).background(Color.White.copy(alpha = 0.25f))) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(height).background(fill))
    }
}

/** A card's picture: a standing poster ([tall]) or a lying one, with its name when the picture doesn't say it. */
@Composable
internal fun CardPicture(
    repo: HomeRepository, folders: DriveFolders, card: DriveCard, tall: Boolean,
    /** 0 to 1: a thin line along the bottom of a part-watched card. */
    progress: Float?, modifier: Modifier,
) {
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
    val named = tall && pics != null && pic?.poster != true
    Box(modifier.clip(RoundedCornerShape(10.dp)).background(tileColor(card.title))) {
        if (pic == null) SIcon(if (card.series != null && card.episode == null) Lucide.Tv else Lucide.Film, 28.dp, Color.White.copy(alpha = 0.7f), Modifier.align(Alignment.Center).padding(bottom = 24.dp).size(28.dp))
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

/**
 * What fills the screen behind Home and a series: the card's wide picture (or poster), else a frame of the film, else its
 * tile colour, faded under the words by [fade]. A tall poster shows its top part.
 * One full-size picture is held at a time: while the next one loads, a tiny copy of the last stands in for it.
 */
@Composable
internal fun Backdrop(repo: HomeRepository, folders: DriveFolders, card: DriveCard?, fade: List<Brush> = HomeFade) {
    val screen = LocalWindowInfo.current.containerSize.width.coerceIn(640, 1920)
    var picture by remember { mutableStateOf<Bitmap?>(null) }
    var tile by remember { mutableStateOf(DriveBg) }
    // Under the picture while it fades in: the one before it.
    var lastPicture by remember { mutableStateOf<Bitmap?>(null) }
    var lastTile by remember { mutableStateOf(DriveBg) }
    val shown = remember { Animatable(0f) }
    LaunchedEffect(card?.id) {
        if (card == null) return@LaunchedEffect
        if (shown.value > 0f) {
            lastPicture = picture?.let { it.scale(160, (160 * it.height / it.width).coerceAtLeast(1)) }
            lastTile = tile
            shown.snapTo(0f)
        }
        picture = null
        val token = repo.client.token
        val drive = repo.drive
        // The hub's 1280-wide copy, that file itself, then a frame.
        suspend fun load(url: String?) = DriveMedia.bitmap(url, token, screen, cache = false)
        if (!card.wanted) {
            val art = artOf(folders, card)
            picture = (art.backdrop ?: art.poster)?.let { load(drive.thumbUrl(it, backdrop = true)) ?: load(drive.fileUrl(it)) }
                ?: load(drive.thumbUrl(card.entry.path, backdrop = true))
        }
        tile = tileColor(card.title)
        shown.animateTo(1f, tween(250))
        lastPicture = null
    }
    Box(Modifier.fillMaxSize().background(DriveBg)) {
        Backing(lastPicture, lastTile)
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = shown.value }) { Backing(picture, tile) }
        for (b in fade) Box(Modifier.fillMaxSize().background(b))
    }
}

@Composable
private fun Backing(picture: Bitmap?, tile: Color) {
    if (picture != null) Image(picture.asImageBitmap(), null, Modifier.fillMaxSize(), alignment = Alignment.TopCenter, contentScale = ContentScale.Crop)
    else Box(Modifier.fillMaxSize().background(tile))
}

/** [DriveBg] going from [from] to [to] opacity between two points, eased at both ends so no line shows where it starts or stops. */
internal fun fade(from: Float, to: Float, start: Float, end: Float) = Array(17) {
    val t = it / 16f
    start + (end - start) * t to DriveBg.copy(alpha = from + (to - from) * t * t * (3 - 2 * t))
}

/** The words end at 69 % of the width and have to be readable over a white picture. */
private val HomeFade = listOf(Brush.horizontalGradient(*fade(0.92f, 0.3f, 0.4f, 1f)), Brush.verticalGradient(*fade(0f, 1f, 0.22f, 0.72f)))

/** A series has words all over the screen: its picture only glows through. */
internal val SeriesFade = listOf(Brush.horizontalGradient(listOf(DriveBg.copy(alpha = 0.95f), DriveBg.copy(alpha = 0.82f))))

/** Hold Select on a film, series or episode: play it, or say whether you like it. [rating] is 1 liked, -1 disliked. [onForget] is for one in Continue watching. */
@Composable
internal fun CardMenu(card: DriveCard, rating: Int, onOpen: () -> Unit, onRate: (Int) -> Unit, onForget: (() -> Unit)? = null, onClose: () -> Unit) {
    val whole = card.series != null && card.episode == null
    ModalCard(onDismiss = onClose, maxWidth = 440) {
        // The hold that opened this is still going: its repeats and its release press nothing.
        var armed by remember { mutableStateOf(false) }
        Column(Modifier.onPreviewKeyEvent { e ->
            if (e.isSelect() && e.type == KeyEventType.KeyDown && e.repeat() == 0) armed = true
            e.isSelect() && !armed
            // A phone lying down is too low for all of it.
        }.then(if (isTv()) Modifier else Modifier.verticalScroll(rememberScrollState()))) {
            Text(card.title, color = Color.White, fontSize = 24.sp, lineHeight = 29.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            (card.episode?.let { "${it.code}, ${it.label}" } ?: card.entry.description?.takeIf { card.wanted })?.let {
                Text(it, color = Tw.slate300, fontSize = 16.sp, lineHeight = 21.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
            }
            Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (!card.wanted) MenuButton(if (whole) "Seasons and episodes" else "Play", if (whole) Lucide.List else Lucide.Play, false, Modifier.tvInitialFocus(), onOpen)
                MenuButton(if (rating > 0) "You like this. Take it back" else "Like", Lucide.ThumbsUp, rating > 0, if (card.wanted) Modifier.tvInitialFocus() else Modifier) { onRate(if (rating > 0) 0 else 1) }
                MenuButton(if (rating < 0) "Not for you. Take it back" else if (card.wanted) "Not for me" else "Dislike", Lucide.ThumbsDown, rating < 0) { onRate(if (rating < 0) 0 else -1) }
                onForget?.let { MenuButton("Remove from Continue watching", Lucide.X, false, onClick = it) }
                MenuButton("Close", null, false, onClick = onClose)
            }
        }
    }
}

@Composable
private fun MenuButton(label: String, icon: ImageVector?, on: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    if (on) BtnPrimary(modifier.fillMaxWidth(), onClick = onClick) { icon?.let { BtnIcon(it, 20.dp) }; BtnText(label, 18) }
    else BtnGhost(modifier.fillMaxWidth(), onClick = onClick) { icon?.let { BtnIcon(it, 20.dp) }; BtnText(label, 18) }
}
