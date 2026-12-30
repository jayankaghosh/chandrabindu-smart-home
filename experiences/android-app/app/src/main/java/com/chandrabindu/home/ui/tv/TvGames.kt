package com.chandrabindu.home.ui.tv

import android.annotation.SuppressLint
import android.os.Build
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebViewRenderProcess
import android.webkit.WebViewRenderProcessClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.TvSides
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.LocalSleek
import kotlinx.coroutines.delay

private const val COOKIE = "shc_session"
private val Backdrop = Color(0xFF062F32)

/** Back is the page's own: it pauses a game, closes a sheet, or goes to "/" from its first page. A page that isn't up yet just leaves. */
private const val BACK_JS =
    "document.querySelector('.gn-tv') ? window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})) : location.assign('/')"

private enum class Web { LOADING, OPEN, FAILED }

/** Game Nights: the hub's own page, so a game added on the hub is here without a new app. */
@Composable
internal fun TvGames(s: HomeState, onExit: () -> Unit) {
    val token = s.session?.token ?: return
    var turn by remember { mutableIntStateOf(0) }
    var phase by remember { mutableStateOf(Web.LOADING) }
    var web by remember { mutableStateOf<WebView?>(null) }

    BackHandler { if (phase == Web.OPEN) web?.evaluateJavascript(BACK_JS, null) else onExit() }
    // The sign-in is lent to the page only while this is open. Not taken back with a page: a stuck one closes after the next has opened.
    DisposableEffect(s.serverAddress) {
        val lentTo = s.serverAddress
        onDispose { CookieManager.getInstance().setCookie(lentTo, "$COOKIE=; Path=/; Max-Age=0") }
    }
    // Everyone looks at the TV and plays on their phones: no key comes for minutes.
    LaunchedEffect(phase) { while (phase == Web.OPEN) { Idle.touched(); delay(5_000) } }

    Box(Modifier.fillMaxSize().background(Backdrop), contentAlignment = Alignment.Center) {
        if (phase == Web.FAILED) {
            val again = remember { FocusRequester() }
            LaunchedEffect(Unit) { withFrameNanos { }; runCatching { again.requestFocus() } }
            Column(Modifier.padding(horizontal = SafeX, vertical = SafeY), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(24.dp)) {
                Text("Game Nights didn't open. Is the hub on?", fontSize = 22.sp, color = Color.White)
                BtnPrimary(Modifier.focusRequester(again), onClick = { turn++; phase = Web.LOADING }) { BtnText("Try again") }
            }
        } else {
            key(turn, s.serverAddress, token) {
                AndroidView(
                    factory = { context ->
                        gamesView(context, s.serverAddress, token, onExit, onOpen = { if (phase == Web.LOADING) phase = Web.OPEN }, onFail = { phase = Web.FAILED }, onStuck = { turn++; phase = Web.LOADING }).also { web = it }
                    },
                    modifier = Modifier.fillMaxSize(),
                    onRelease = {
                        if (web === it) web = null
                        it.destroy()
                    },
                )
            }
            if (phase == Web.LOADING) CircularProgressIndicator(color = Color.White)
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
private fun gamesView(context: android.content.Context, address: String, token: String, onExit: () -> Unit, onOpen: () -> Unit, onFail: () -> Unit, onStuck: () -> Unit) =
    WebView(context).apply {
        setBackgroundColor(android.graphics.Color.rgb(6, 47, 50))
        keepScreenOn = true
        isFocusableInTouchMode = true
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        var stuck = false
        // Android says so when a press gets no answer for five seconds. The page is ended and opened again: the hub has the
        // game, so it goes on where it was. shortcut: Android 10 and later, older ones need the page asked as the Vega app does.
        if (Build.VERSION.SDK_INT >= 29) webViewRenderProcessClient = object : WebViewRenderProcessClient() {
            override fun onRenderProcessUnresponsive(view: WebView, renderer: WebViewRenderProcess?) {
                if (stuck) return
                stuck = true
                if (renderer?.terminate() != true) view.post(onStuck)
            }

            override fun onRenderProcessResponsive(view: WebView, renderer: WebViewRenderProcess?) = Unit
        }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (!request.isForMainFrame || TvSides.inGames(request.url.toString(), address)) return false
                view.post(onExit)
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (!TvSides.inGames(url, address)) return
                view.requestFocus()
                onOpen()
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) onFail()
            }

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame) onFail()
            }

            // A TV short of memory ends the page, and without this the whole app with it.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                view.post(if (stuck) onStuck else onFail)
                return true
            }
        }
        CookieManager.getInstance().setCookie(address, "$COOKIE=$token; Path=/; HttpOnly") { loadUrl("$address/games") }
    }
