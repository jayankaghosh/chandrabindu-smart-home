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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.RoundedXl
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.pressable

/** A row on the Library or Theatre: its label and the entries, newest first. */
internal data class TvRowData(val label: String, val entries: List<DriveEntry>)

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
internal fun ProgressLine(fraction: Float, modifier: Modifier = Modifier, height: Dp = 6.dp) {
    Box(modifier.fillMaxWidth().height(height).clip(CircleShape).background(Color.White.copy(alpha = 0.25f))) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(height).background(Tw.sky500))
    }
}

/**
 * The 320 px thumbnail while the card is on screen, kept out of the shared cache so a long row
 * holds only what's visible. Null while loading, and for files with none (the hub has no ffmpeg).
 */
@Composable
internal fun rememberThumb(repo: HomeRepository, e: DriveEntry): Bitmap? {
    if (e.kind != DriveKind.VIDEO && e.kind != DriveKind.IMAGE && e.kind != DriveKind.AUDIO) return null
    val bmp by produceState<Bitmap?>(null, e.path) { value = DriveMedia.bitmap(repo.drive.thumbUrl(e.path), repo.client.token, 320, cache = false) }
    return bmp
}

/** One card: a picture (or a coloured tile) that grows on focus, with the cleaned title below. */
@Composable
internal fun TvCard(
    repo: HomeRepository,
    e: DriveEntry,
    width: Dp,
    modifier: Modifier = Modifier,
    progress: Float? = null,
    onFocus: () -> Unit = {},
    onClick: () -> Unit,
) {
    val sk = LocalSleek.current
    val title = MediaTitles.cleanTitle(e.name)
    val bmp = rememberThumb(repo, e)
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

/** A labelled row of cards scrolling sideways; only the cards on screen are composed. */
@Composable
internal fun TvRow(
    repo: HomeRepository,
    row: TvRowData,
    firstCard: FocusRequester?,
    progress: (DriveEntry) -> Float? = { null },
    onFocus: (DriveEntry) -> Unit = {},
    onOpen: (DriveEntry) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(row.label, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = LocalSleek.current.title)
        // Room either side for the focus growth and ring.
        LazyRow(horizontalArrangement = Arrangement.spacedBy(18.dp), contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp)) {
            itemsIndexed(row.entries, key = { _, e -> e.path }) { i, e ->
                TvCard(
                    repo, e, cardWidth(e.kind),
                    modifier = if (i == 0 && firstCard != null) Modifier.focusRequester(firstCard) else Modifier,
                    progress = progress(e), onFocus = { onFocus(e) },
                ) { onOpen(e) }
            }
        }
    }
}

/** Library: one row per type across the whole house drive. Empty rows are left out. */
@Composable
internal fun TvLibrary(repo: HomeRepository, rows: List<TvRowData>, firstCard: FocusRequester, onOpen: (DriveEntry, List<DriveEntry>) -> Unit) {
    val shown = rows.filter { it.entries.isNotEmpty() }
    if (shown.isEmpty()) {
        Text("Nothing here yet", fontSize = 18.sp, color = LocalSleek.current.muted, modifier = Modifier.padding(vertical = 40.dp))
        return
    }
    LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(20.dp), contentPadding = PaddingValues(bottom = 48.dp)) {
        items(shown, key = { it.label }) { row ->
            TvRow(repo, row, if (row === shown.first()) firstCard else null) { onOpen(it, row.entries) }
        }
    }
}
