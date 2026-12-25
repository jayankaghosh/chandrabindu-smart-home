package com.chandrabindu.home.ui.theatre

import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Confirmation
import com.chandrabindu.home.data.Confirmation.Block
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import kotlin.math.max
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** [content] only once everything the hub asks about the video at [path] is agreed to, one question after another. Same as the Vega app's Gate.tsx. */
@Composable
internal fun FilmGate(repo: HomeRepository, path: String, onLeave: () -> Unit, content: @Composable () -> Unit) {
    val scope = rememberCoroutineScope()
    var asks by remember { mutableStateOf<List<Confirmation>?>(null) }
    var trouble by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var attempt by remember { mutableIntStateOf(0) }
    LaunchedEffect(attempt) {
        trouble = false
        try {
            asks = repo.drive.confirmations(path)
        } catch (_: DriveException) {
            trouble = true
        }
    }
    if (asks?.isEmpty() == true) return content()

    BackHandler(onBack = onLeave)
    val ask = asks?.first()
    when {
        ask != null -> key(ask.id) {
            Ask(
                ask.title, if (trouble) "That couldn't be saved. Try again." else null, solid = true,
                ask.accept to {
                    if (!busy) scope.launch {
                        busy = true
                        try {
                            repo.drive.confirm(path, ask.id)
                            trouble = false
                            asks = asks?.drop(1)
                        } catch (_: DriveException) {
                            trouble = true
                        } finally {
                            busy = false
                        }
                    }
                },
                ask.deny to onLeave,
                content = { Message(repo, ask.blocks) },
            )
        }
        trouble -> Ask(
            "This couldn't be opened", "The hub didn't say whether there is something to agree to first.", solid = true,
            "Try again" to { attempt++ }, "Close" to onLeave,
        )
        else -> Box(Modifier.fillMaxSize().background(Ink), contentAlignment = Alignment.Center) { Spinner(48.dp, Accent) }
    }
}

/** "#rgb" or "#rrggbb". */
internal fun hexColor(s: String?): Color? {
    val h = s?.removePrefix("#") ?: return null
    val full = if (h.length == 3) h.map { "$it$it" }.joinToString("") else h
    return full.takeIf { it.length == 6 }?.toLongOrNull(16)?.let { Color(0xFF000000 or it) }
}

@Composable
private fun Message(repo: HomeRepository, blocks: List<Block>) {
    Column(Modifier.widthIn(max = 560.dp).fillMaxWidth().heightIn(max = 340.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        for (b in blocks) when (b) {
            is Block.Picture -> {
                val bmp by produceState<Bitmap?>(null, b.src) { value = DriveMedia.bitmap(repo.drive.pictureUrl(b.src), repo.client.token, 1024) }
                Box(Modifier.fillMaxWidth(), contentAlignment = if (b.centered) Alignment.Center else Alignment.CenterStart) {
                    bmp?.let { Image(it.asImageBitmap(), b.alt, Modifier.width(b.width.dp), contentScale = ContentScale.FillWidth) }
                }
            }
            is Block.Words -> {
                val size = when (b.size) { "large" -> 24; "small" -> 14; else -> 18 }
                Text(
                    buildAnnotatedString {
                        b.bullet?.let { append("$it ") }
                        for (r in b.runs) withStyle(
                            SpanStyle(
                                hexColor(r.color) ?: Color.Unspecified, fontWeight = if (r.bold) FontWeight.Bold else null,
                                fontStyle = if (r.italic) FontStyle.Italic else null, textDecoration = if (r.underline) TextDecoration.Underline else null,
                            ),
                        ) { append(r.text) }
                    },
                    color = if (b.size == "large") Color.White else Tw.slate300, fontSize = size.sp, lineHeight = (size * 1.35f).sp,
                    textAlign = if (b.centered) TextAlign.Center else TextAlign.Start, modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
