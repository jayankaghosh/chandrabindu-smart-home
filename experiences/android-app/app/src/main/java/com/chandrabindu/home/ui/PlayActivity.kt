package com.chandrabindu.home.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.TakePicture
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.chandrabindu.home.App
import com.chandrabindu.home.data.GameLink
import okhttp3.HttpUrl
import java.io.File

/** A phone's side of Game Nights, opened from the page a TV's QR leads to. For guests too: the page never gets this app's sign-in. */
// There are no fragments here, so how old that library is doesn't matter.
@SuppressLint("InvalidFragmentVersionForActivityResult")
class PlayActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var page: HttpUrl
    private var asked: ValueCallback<Array<Uri>>? = null
    private var photo: Uri? = null

    /** The camera app, on the side the page asks for. There is no official way to say which; these are what camera apps listen to. */
    private class Camera(private val front: () -> Boolean) : TakePicture() {
        override fun createIntent(context: Context, input: Uri): Intent = super.createIntent(context, input).apply {
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            if (front()) {
                putExtra("android.intent.extras.CAMERA_FACING", 1)
                putExtra("android.intent.extras.LENS_FACING_FRONT", 1)
                putExtra("android.intent.extra.USE_FRONT_CAMERA", true)
            }
        }
    }
    private var selfie = true
    private val camera = registerForActivityResult(Camera { selfie }) { took -> answer(photo.takeIf { took }) }
    private val gallery = registerForActivityResult(PickVisualMedia()) { answer(it) }

    private fun answer(uri: Uri?) {
        asked?.onReceiveValue(uri?.let { arrayOf(it) })
        asked = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        page = pageOf(intent) ?: return refuse()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        web = view()
        val root = FrameLayout(this).apply {
            setBackgroundColor(0xFF062F32.toInt())
            addView(web)
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, all ->
            val i = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        open()
    }

    /** Another QR was scanned with this still open. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        page = pageOf(intent) ?: return refuse()
        open()
    }

    private fun pageOf(i: Intent?) = GameLink.page(i?.dataString, App.repo.servers.current)

    private fun refuse() = close("This link doesn't lead to a game at home.")

    private fun close(why: String) {
        Toast.makeText(this, why, Toast.LENGTH_LONG).show()
        finish()
    }

    /** Whatever an older version of this app may have left behind goes first: here everyone is a guest. */
    private fun open() = CookieManager.getInstance().setCookie(page.toString(), "shc_session=; Path=/; Max-Age=0") { web.loadUrl(page.toString()) }

    @SuppressLint("SetJavaScriptEnabled")
    private fun view() = WebView(this).apply {
        setBackgroundColor(Color.TRANSPARENT)
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.userAgentString += " ChandrabinduApp"
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (GameLink.stays(request.url.toString(), page)) return false
                // Something else that was tapped is for the browser. A page that goes there by itself just doesn't.
                if (request.isForMainFrame && request.hasGesture() && request.url.scheme in setOf("http", "https")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                return true
            }

            // Android only says that a camera is wanted, not which one. The page knows.
            override fun onPageFinished(view: WebView, url: String) =
                view.evaluateJavascript("document.addEventListener('click',e=>{if(e.target.type==='file')window.cameraWanted=e.target.getAttribute('capture')},true)", null)

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) close("The game didn't open. Are you on the home Wi-Fi?")
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                close("The game closed by itself. Scan the code again.")
                return true
            }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                answer(null)
                asked = callback
                if (!params.isCaptureEnabled) pick() else view.evaluateJavascript("window.cameraWanted") { shoot(front = it != "\"environment\"") }
                return true
            }
        }
    }

    private fun pick() { runCatching { gallery.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }.onFailure { answer(null) } }

    private fun shoot(front: Boolean) {
        selfie = front
        // The photo before this one has been sent long ago.
        val dir = File(cacheDir, "game-photos").apply { deleteRecursively(); mkdirs() }
        val to = FileProvider.getUriForFile(this, "$packageName.photos", File(dir, "${System.currentTimeMillis()}.jpg"))
        photo = to
        // No camera app: a photo from the gallery is the next best.
        runCatching { camera.launch(to) }.onFailure { pick() }
    }

    override fun onDestroy() {
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }
}
