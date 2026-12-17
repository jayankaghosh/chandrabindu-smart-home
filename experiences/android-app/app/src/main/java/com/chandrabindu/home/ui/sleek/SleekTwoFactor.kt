package com.chandrabindu.home.ui.sleek

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.view.WindowManager
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.SettingsLogic
import com.chandrabindu.home.data.TwoFactorStep
import kotlinx.coroutines.launch

// TwoFactorSteps.tsx: the authenticator code step and the one-time backup codes.

/** Copies text; [sensitive] keeps it out of the clipboard preview (Android 13+). */
fun copyText(context: Context, text: String, sensitive: Boolean = false) {
    val clip = ClipData.newPlainText("Chandrabindu", text)
    if (sensitive && Build.VERSION.SDK_INT >= 33) {
        clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
    }
    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
}

/** The code step: for setup also the QR, the key and a hand-off to an authenticator app on this phone. */
@Composable
fun TwoFactorCodeForm(step: TwoFactorStep, submit: suspend (String) -> String?, cancel: () -> Unit) {
    val sk = LocalSleek.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var copied by remember { mutableStateOf(false) }
    val qr = remember(step.qr) {
        step.qr?.let(SettingsLogic::dataUrlBytes)?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }?.asImageBitmap()
    }
    val ready = code.count { !it.isWhitespace() } >= 6
    fun send() {
        if (busy || !ready) return
        busy = true
        error = null
        scope.launch {
            error = submit(code.trim())
            if (error != null) code = ""
            busy = false
        }
    }

    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (step.isSetup) {
            Note("Add this home to an authenticator app, then type the 6-digit code it shows.")
            step.otpauthUrl?.let { url ->
                BtnGhost(Modifier.fillMaxWidth(), onClick = {
                    try {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    } catch (_: ActivityNotFoundException) {
                        error = "No authenticator app on this phone takes the link. Install one, or scan the code from another phone."
                    }
                }) { BtnIcon(Lucide.KeyRound); BtnText("Add to authenticator app") }
            }
            qr?.let {
                Image(
                    it, contentDescription = "QR code to scan from another phone", filterQuality = FilterQuality.None,
                    modifier = Modifier.size(196.dp).background(Color.White, RoundedXl).padding(8.dp),
                )
            }
            step.secret?.let { secret ->
                Column(
                    Modifier.pressable { copyText(context, secret, sensitive = true); copied = true }.padding(4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(if (copied) "Key copied" else "Or enter this key (tap to copy)", fontSize = 12.sp, color = sk.faint)
                    Text(SettingsLogic.chunked(secret), fontFamily = FontFamily.Monospace, fontSize = 15.sp, color = sk.title, textAlign = TextAlign.Center)
                }
            }
        } else {
            Note("Type the 6-digit code from your authenticator app. Lost your phone? Use a backup code.")
        }
        GlassField(
            code, { code = it; error = null }, if (step.isSetup) "123456" else "123456 or backup code",
            Modifier.fillMaxWidth().semantics { contentType = ContentType.SmsOtpCode },
            big = true, keyboardType = if (step.isSetup) KeyboardType.NumberPassword else KeyboardType.Ascii,
            imeAction = ImeAction.Go, onDone = ::send,
        )
        error?.let { Text(it, color = Tw.red500, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.fillMaxWidth()) }
        BtnPrimary(Modifier.fillMaxWidth(), enabled = ready && !busy, padding = PaddingValues(vertical = 14.dp), onClick = ::send) {
            if (busy) Spinner(18.dp, LocalContentColor.current)
            BtnText(if (step.isSetup) "Turn on" else "Verify", 16)
        }
        BtnGhost(Modifier.fillMaxWidth(), enabled = !busy, onClick = cancel) { BtnText("Back") }
    }
}

/** Shown once, with copy, until they're saved. No screenshots or recents thumbnail while it shows. */
@Composable
fun BackupCodesForm(codes: List<String>, onDone: () -> Unit) {
    val sk = LocalSleek.current
    val context = LocalContext.current
    val window = (context as? Activity)?.window
    var copied by remember { mutableStateOf(false) }
    DisposableEffect(window) {
        window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Note("Keep these backup codes somewhere safe. Each one signs you in once if you lose your phone. They won't be shown again.")
        Column(
            Modifier.fillMaxWidth().glass(sk, RoundedXl, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.55f)).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            for (pair in codes.chunked(2)) Row(Modifier.fillMaxWidth()) {
                for (c in pair) Text(c, fontFamily = FontFamily.Monospace, fontSize = 15.sp, color = sk.title, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
            }
        }
        BtnGhost(Modifier.fillMaxWidth(), onClick = { copyText(context, codes.joinToString("\n"), sensitive = true); copied = true }) {
            BtnIcon(if (copied) Lucide.Check else Lucide.Copy)
            BtnText(if (copied) "Copied" else "Copy codes")
        }
        BtnPrimary(Modifier.fillMaxWidth(), padding = PaddingValues(vertical = 14.dp), onClick = onDone) { BtnText("I've saved them", 16) }
    }
}

@Composable
private fun AuthCard(s: HomeState?, title: String, subtitle: String, content: @Composable () -> Unit) {
    val sk = LocalSleek.current
    AuthScaffold {
        Column(Modifier.widthIn(max = 448.dp).fillMaxWidth().glass(sk).padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            s?.let { SleekLogo(64, it.serverAddress) }
            Spacer(Modifier.height(18.dp))
            Text(title, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = sk.title, letterSpacing = (-0.4).sp, textAlign = TextAlign.Center)
            Text(subtitle, fontSize = 14.sp, color = sk.muted, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp, bottom = 20.dp))
            content()
        }
    }
}

/** The step after a correct password on a house that requires an authenticator. */
@Composable
fun SleekTwoFactorScreen(repo: HomeRepository, s: HomeState, step: TwoFactorStep) {
    androidx.activity.compose.BackHandler { repo.cancelTwoFactor() }
    AuthCard(s, "Welcome back", if (step.isSetup) "This home needs an authenticator app" else "One more step") {
        TwoFactorCodeForm(step, submit = { repo.verifyTwoFactor(it) }, cancel = { repo.cancelTwoFactor() })
    }
}

@Composable
fun SleekBackupCodesScreen(codes: List<String>, onDone: () -> Unit) {
    AuthCard(null, "Your authenticator is set up", "Save your backup codes") { BackupCodesForm(codes, onDone) }
}
