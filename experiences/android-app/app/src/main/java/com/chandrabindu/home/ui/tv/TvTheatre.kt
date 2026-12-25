package com.chandrabindu.home.ui.tv

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.CardWords
import com.chandrabindu.home.data.DriveAt
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveLibrary
import com.chandrabindu.home.data.DriveRow
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Places
import com.chandrabindu.home.data.Taste
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.theatre.DriveFolders
import com.chandrabindu.home.ui.theatre.Film
import com.chandrabindu.home.ui.theatre.fade
import kotlinx.coroutines.delay

/**
 * Drive's Home, and Films and Series, which look the same: what the focused film or series is about, over its picture ([Backdrop], drawn behind this), and one row
 * of cards at a time below: Continue watching, Recently added, what the hub suggests, Series and one per genre.
 * [rowsOf] makes the page's rows. [onHero] gets the card focus has settled on: the one to show behind it all.
 */
@Composable
internal fun TvTheatre(
    repo: HomeRepository,
    folders: DriveFolders,
    rowsOf: (Places, Taste) -> List<DriveRow>,
    taste: Taste,
    places: Places,
    restore: DriveAt?,
    onHero: (DriveCard) -> Unit,
    onFocus: (DriveAt) -> Unit,
    onHold: (DriveCard) -> Unit,
    onOpen: (DriveCard, DriveRow) -> Unit,
) {
    val rows = remember(places, taste) { rowsOf(places, taste) }
    var focused by remember { mutableStateOf(restore) }
    // The words and the picture follow focus only once it settles, so moving along a row fetches nothing.
    var settled by remember { mutableStateOf(restore) }
    LaunchedEffect(focused) {
        delay(300)
        settled = focused
    }
    val hero = remember(rows, settled) { DriveLibrary.pickIn(rows, settled)?.second }
    LaunchedEffect(hero) { hero?.let(onHero) }
    if (hero == null) return Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CenterNote(Lucide.Film, "No films yet", "Films and series added to the drive show here.") }

    val d = CardWords.of(hero, places)
    val rating = taste.ratings[hero.id] ?: 0
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.weight(1f).padding(start = DriveLeft, top = 36.dp).width(560.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(d.title, color = Color.White, fontSize = 40.sp, lineHeight = 44.sp, fontWeight = FontWeight.ExtraBold, maxLines = if (d.title.length > 26) 2 else 1, overflow = TextOverflow.Ellipsis)
            Text(d.info, color = Tw.slate300, fontSize = 17.sp, lineHeight = 22.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            // With larger system text this gives way, not the line under it.
            d.about?.let { Text(it, color = Tw.slate200, fontSize = 17.sp, lineHeight = 23.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false)) }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (rating != 0) SIcon(if (rating > 0) Lucide.ThumbsUp else Lucide.ThumbsDown, 16.dp, Tw.slate300)
                Text(
                    when {
                        hero.wanted -> "Hold Select if this is not for you"
                        rating > 0 -> "You like this"
                        rating < 0 -> "Not for you"
                        else -> "Hold Select to like or dislike"
                    },
                    color = Tw.slate400, fontSize = 15.sp, lineHeight = 20.sp,
                )
            }
        }
        TvRows(repo, folders, rows, places, restore, { card, row -> DriveAt(row.key, card.id, card.series?.id).let { focused = it; onFocus(it) } }, onHold, onOpen)
    }
}

/** Behind the menu, so that cards that scroll past the edge go dark under its icons. */
internal val MenuFade = Brush.horizontalGradient(*fade(1f, 0f, 0.5f, 1f))
