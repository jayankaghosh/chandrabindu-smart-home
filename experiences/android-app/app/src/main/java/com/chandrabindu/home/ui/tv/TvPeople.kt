package com.chandrabindu.home.ui.tv

import com.chandrabindu.home.data.HourClock
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.chandrabindu.home.data.AvatarChoice
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.GlassField
import com.chandrabindu.home.ui.sleek.HubImages
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.glass
import com.chandrabindu.home.ui.sleek.hostOf
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlinx.coroutines.launch

// Several people on one TV: who is watching, and each one's name and picture (WhoScreen.tsx, ProfileScreen.tsx).

private const val NAME_MAX = 24
private val Tile = Color(0xFF5C6880)

/** A person's picture on the same quiet tile as everyone's, or their initial while there is none. */
@Composable
internal fun TvAvatar(base: String, id: String?, name: String, size: Dp) {
    val context = LocalContext.current
    var image by remember(base, id) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(base, id) { if (id != null) image = HubImages.avatar(context, base, id) }
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.22f)).background(Tile), contentAlignment = Alignment.Center) {
        image?.let { Image(it, null, Modifier.size(size)) }
            ?: Text((name.trim().firstOrNull() ?: '?').uppercase(), fontSize = (size.value * 0.45f).sp, fontWeight = FontWeight.SemiBold, color = Color.White)
    }
}

/** "Who's watching?": everyone signed in on this TV, and a way to add someone. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TvWho(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val last = s.people.maxByOrNull { it.usedAt }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = SafeX, vertical = SafeY),
        verticalArrangement = Arrangement.spacedBy(28.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Who's watching?", fontSize = 38.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(28.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(28.dp)) {
            for (p in s.people) Person(p.label, if (p == last) Modifier.tvInitialFocus() else Modifier, { repo.pick(p.username) }) { TvAvatar(s.serverAddress, p.avatar, p.label, PersonSize) }
            Person("Add user", Modifier, { repo.addUser() }) {
                Box(Modifier.size(PersonSize).glass(sk, PersonShape).border(2.dp, sk.glassBorder, PersonShape), contentAlignment = Alignment.Center) {
                    Text("+", fontSize = 56.sp, fontWeight = FontWeight.Light, color = sk.muted)
                }
            }
        }
        Row(Modifier.heightIn(min = 24.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (s.session != null) Spinner(20.dp, sk.text)
            s.loginError?.let { Text(it, color = Tw.red500, fontSize = 17.sp, textAlign = TextAlign.Center) }
        }
        BtnGhost(onClick = { repo.showServerScreen() }) { BtnText("Change hub (${hostOf(s.serverAddress)})", 16) }
    }
}

private val PersonSize = 136.dp
private val PersonShape = RoundedCornerShape(PersonSize * 0.22f)

@Composable
private fun Person(name: String, modifier: Modifier, onClick: () -> Unit, picture: @Composable () -> Unit) {
    Column(Modifier.width(PersonSize), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        TvPress(name, PersonSize * 0.22f, modifier, grow = 1.08f, onClick = onClick) { picture() }
        Text(name, fontSize = 20.sp, fontWeight = FontWeight.Medium, color = LocalSleek.current.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** After a sign-in: a name, then a picture. */
@Composable
fun TvProfile(repo: HomeRepository, s: HomeState) {
    var name by rememberSaveable { mutableStateOf(s.session?.name.orEmpty()) }
    var picture by rememberSaveable { mutableStateOf(false) }
    val saver = rememberSaver(repo)
    if (!picture) return NameStep(name, "Next", false, null, onBack = { repo.switchUser() }) { name = it; picture = true }
    AvatarStep(s.serverAddress, s.avatars, s.session?.avatar, saver.busy, saver.error, onBack = { picture = false }) { saver.save(name, it) {} }
}

private class Saver(private val repo: HomeRepository, private val scope: kotlinx.coroutines.CoroutineScope) {
    var busy by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)

    fun save(name: String?, avatar: String?, done: () -> Unit) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            error = repo.saveProfile(name, avatar)
            busy = false
            if (error == null) done()
        }
    }
}

@Composable
private fun rememberSaver(repo: HomeRepository): Saver {
    val scope = rememberCoroutineScope()
    return remember { Saver(repo, scope) }
}

@Composable
private fun NameStep(initial: String, done: String, busy: Boolean, error: String?, onBack: () -> Unit, onDone: (String) -> Unit) {
    val sk = LocalSleek.current
    var name by rememberSaveable { mutableStateOf(initial) }
    fun go() {
        if (name.isNotBlank() && !busy) onDone(name.trim())
    }
    BackHandler(onBack = onBack)
    Box(Modifier.fillMaxSize().padding(horizontal = SafeX, vertical = SafeY), contentAlignment = Alignment.Center) {
        Column(Modifier.widthIn(max = 640.dp).fillMaxWidth().glass(sk).padding(32.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("What should we call you?", fontSize = 32.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            Text("This is the name the TVs show. You can change it later in Settings.", fontSize = 18.sp, lineHeight = 25.sp, color = sk.muted)
            GlassField(name, { name = it.take(NAME_MAX) }, "Your name", Modifier.fillMaxWidth().tvInitialFocus(), big = true, imeAction = ImeAction.Go, onDone = ::go)
            error?.let { Text(it, color = Tw.red500, fontSize = 16.sp) }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BtnPrimary(enabled = name.isNotBlank() && !busy, padding = PaddingValues(horizontal = 24.dp, vertical = 12.dp), onClick = ::go) {
                    if (busy) Spinner(18.dp, LocalContentColor.current)
                    BtnText(done, 18)
                }
                BtnGhost(onClick = onBack) { BtnText("Back", 18) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AvatarStep(base: String, avatars: List<AvatarChoice>, current: String?, busy: Boolean, error: String?, onBack: () -> Unit, onPick: (String) -> Unit) {
    val sk = LocalSleek.current
    val first = avatars.firstOrNull { it.id == current } ?: avatars.firstOrNull()
    BackHandler(onBack = onBack)
    Column(Modifier.fillMaxSize().padding(start = SafeX, end = SafeX, top = SafeY)) {
        Row(Modifier.padding(start = 6.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            Text("Choose your avatar", fontSize = 32.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            if (busy) Spinner(22.dp, sk.text)
            error?.let { Text(it, color = Tw.red500, fontSize = 16.sp) }
        }
        if (avatars.isEmpty()) {
            Text("The avatars couldn't be loaded from your hub. Try again in a moment.", fontSize = 18.sp, color = sk.muted, modifier = Modifier.padding(start = 6.dp, bottom = 16.dp))
            BtnGhost(Modifier.tvInitialFocus(), onClick = onBack) { BtnText("Back", 18) }
        }
        // The rows keep room for the focused picture to grow.
        FlowRow(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 6.dp, end = 6.dp, top = 8.dp, bottom = SafeY + 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            for (a in avatars) TvPress(if (a.id == current) "${a.name}, chosen" else a.name, 84.dp * 0.22f, if (a == first) Modifier.tvInitialFocus() else Modifier, grow = 1.1f, onClick = { onPick(a.id) }) {
                TvAvatar(base, a.id, a.name, 84.dp)
            }
        }
    }
}

/** Settings > You: the name and picture, and who is watching. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TvYou(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val me = s.session ?: return
    var edit by remember { mutableStateOf<String?>(null) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        TvAvatar(s.serverAddress, me.avatar, me.label, 56.dp)
        Column {
            Text(me.label, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            if (s.isAdmin) Text("Admin", fontSize = 15.sp, color = sk.muted)
        }
    }
    FlowRow(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        BtnPrimary(onClick = { repo.switchUser() }) { BtnText("Switch user", 16) }
        BtnGhost(onClick = { edit = "name" }) { BtnText("Change name", 16) }
        BtnGhost(onClick = { edit = "avatar" }) { BtnText("Change avatar", 16) }
        BtnGhost(onClick = { repo.signOut() }) { Text("Sign out", fontSize = 16.sp, fontWeight = FontWeight.Medium, color = Tw.red500) }
    }
    Text("Signing out takes only you off this TV.", fontSize = 14.sp, color = sk.muted, modifier = Modifier.padding(top = 10.dp))
    val open = edit ?: return
    val saver = rememberSaver(repo)
    // Its own window, so the remote can't reach Settings behind it.
    Dialog({ edit = null }, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Box(Modifier.fillMaxSize().background(if (sk.dark) Color(0xFF0B0D12) else Color(0xFFEEF1F6))) {
            if (open == "name") NameStep(me.name.orEmpty(), "Save", saver.busy, saver.error, onBack = { edit = null }) { n -> saver.save(n, null) { edit = null } }
            else AvatarStep(s.serverAddress, s.avatars, me.avatar, saver.busy, saver.error, onBack = { edit = null }) { a -> saver.save(null, a) { edit = null } }
        }
    }
}

/** Settings > Time format: this person's clock, on every TV and on the web. */
@Composable
fun TvTimeFormat(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf<String?>(null) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        for ((h24, label) in listOf(false to "12-hour, 6:30 PM", true to "24-hour, 18:30")) {
            val press: () -> Unit = { scope.launch { error = repo.saveProfile(hours24 = h24) } }
            if (HourClock.h24 == h24) BtnPrimary(onClick = press) { BtnText(label, 16) } else BtnGhost(onClick = press) { BtnText(label, 16) }
        }
    }
    Text(error ?: "For you, on every TV and on the web.", fontSize = 14.sp, color = if (error != null) Tw.red500 else LocalSleek.current.muted, modifier = Modifier.padding(top = 10.dp))
}

/** A hub nobody has set up yet: that takes a phone or a computer. */
@Composable
fun TvNotSetUp(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    Column(Modifier.fillMaxSize().padding(horizontal = SafeX, vertical = SafeY), verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
        Text("Finish setting up your home first", fontSize = 32.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
        Text("Open ${hostOf(s.serverAddress)} in a browser on your phone or computer, then come back here.", fontSize = 18.sp, color = sk.muted)
        BtnPrimary(Modifier.tvInitialFocus(), padding = PaddingValues(horizontal = 24.dp, vertical = 12.dp), onClick = { repo.reconnect() }) { BtnText("Try again", 18) }
        BtnGhost(onClick = { repo.showServerScreen() }) { BtnText("Change hub", 16) }
    }
}
