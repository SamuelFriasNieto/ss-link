// PROTOTIPO (#548). El juego: la ventana de ss-link en el WebView de Tauri, con el motor en Rust en este proceso, que
// acaba con la partida: el núcleo solo sirve para un juego por proceso. La lista de juegos tiene el suyo (el manifiesto).
package dev.sslink.prototype

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Process
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AlertDialog
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlin.concurrent.thread

class MainActivity : TauriActivity() {
    private external fun setGame(rom: String, data: String, resources: String)
    private external fun stopApp()
    private external fun pauseGame(paused: Boolean)

    private var leaving = false

    override fun onCreate(savedInstanceState: Bundle?) {
        val files = GameFiles(this)
        val rom = files.rom(intent.getStringExtra(GAME)!!)!!
        // Antes de super.onCreate, que es quien arranca Rust.
        setGame(rom.path, files.data.path, files.resources(applicationInfo.nativeLibraryDir).path)
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
        // La cámara no tapa nada de la ventana.
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content)) { view, insets ->
            val hole = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            view.setPadding(hole.left, hole.top, hole.right, hole.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }

    override fun onWebViewCreate(webView: WebView) {
        webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun leave() = runOnUiThread { this@MainActivity.leave() }

            /** Una página, en el navegador. */
            @JavascriptInterface
            fun open(url: String) = runOnUiThread {
                if (url.startsWith("https://")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            }
        }, "sslinkAndroid")
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                AlertDialog.Builder(this@MainActivity)
                    .setMessage("¿Cerrar el juego? Lo que no hayas guardado dentro del juego se pierde.")
                    .setPositiveButton("Cerrar") { _, _ -> leave() }
                    .setNegativeButton("Seguir", null)
                    .show()
            }
        })
    }

    /** Guarda la partida, espera a que acabe y vuelve a la lista. */
    private fun leave() {
        if (leaving) return
        leaving = true
        Toast.makeText(this, "Guardando…", Toast.LENGTH_SHORT).show()
        thread {
            stopApp()
            runOnUiThread { finish() }
        }
    }

    override fun onPause() {
        super.onPause()
        pauseGame(true)
    }

    override fun onResume() {
        super.onResume()
        pauseGame(false)
    }

    override fun onDestroy() {
        stopApp()
        super.onDestroy()
        if (isFinishing) Process.killProcess(Process.myPid())
    }

    companion object {
        const val GAME = "game"

        init { System.loadLibrary("ss_link_prototype_lib") }
    }
}
