// PROTOTIPO (#548). La lista de juegos: añadir uno, abrirlo, y poner o sacar su partida.
package dev.sslink.prototype

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import kotlin.concurrent.thread

class GamesActivity : AppCompatActivity() {
    private lateinit var files: GameFiles
    /** El juego para el que se está eligiendo una partida. */
    private var chosen: String? = null
    private var copying = false

    private val addGame = registerForActivityResult(OpenDocument()) { uri ->
        copy(uri, GameFiles.ENDINGS, "no es un juego de DS (.nds) ni de 3DS (.3ds o .cci)") { from, name, ending ->
            // La partida va con el nombre: otro archivo en su lugar podría ser otro juego, y la app no lo abriría.
            check(files.rom(name) == null) { "ya tienes un juego que se llama así. Cámbiale el nombre al archivo" }
            GameFiles.put(contentResolver.openInputStream(from)!!, files.newRom(name, ending))
        }
    }
    private val putSave = registerForActivityResult(OpenDocument()) { uri ->
        val save = files.save(chosen ?: return@registerForActivityResult)
        copy(uri, listOf(".sav"), "no es una partida (.sav)") { from, _, _ ->
            if (save.exists()) save.copyTo(File("${save.path}.antes"), overwrite = true)
            GameFiles.put(contentResolver.openInputStream(from)!!, save)
        }
    }
    private val takeSave = registerForActivityResult(CreateDocument("application/octet-stream")) { uri ->
        val save = files.save(chosen ?: return@registerForActivityResult)
        copy(uri, listOf(""), "") { to, _, _ -> contentResolver.openOutputStream(to, "wt")!!.use { out -> save.inputStream().use { it.copyTo(out) } } }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        files = GameFiles(this)
        chosen = savedInstanceState?.getString(CHOSEN)
        if (savedInstanceState == null) openAsked()
    }

    /** Para probar desde el PC sin tocar el móvil: `adb shell am start -n …/.GamesActivity --es game <juego>` (medir.mjs). Solo compilada para probar. */
    private fun openAsked() {
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return
        intent.getStringExtra(MainActivity.GAME)?.takeIf { it in files.games() }?.let(::play)
    }

    private fun play(game: String) = startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.GAME, game))

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(CHOSEN, chosen)
    }

    override fun onStart() {
        super.onStart()
        if (!copying) show()
    }

    private fun show(note: String? = null) {
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.text("ss-link, app de prueba", 24f)
        page.text("Juegos de DS y de 3DS. Usa una copia de tu partida: esto es un prototipo.", 16f)
        note?.let { page.text(it, 16f) }
        for (game in files.games()) {
            page.text(game, 18f)
            page.button("Jugar") { play(game) }
            page.button("Poner una partida (.sav)") { chosen = game; putSave.launch(arrayOf("*/*")) }
            if (files.save(game).exists()) page.button("Sacar la partida") { chosen = game; takeSave.launch("$game.sav") }
        }
        if (!copying) page.button("Añadir un juego (.nds, .3ds o .cci)") { addGame.launch(arrayOf("*/*")) }
        val gap = (16 * resources.displayMetrics.density).toInt()
        val scroll = ScrollView(this).apply { addView(page); clipToPadding = false }
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left + gap, bars.top + gap, bars.right + gap, bars.bottom + gap)
            insets
        }
        setContentView(scroll)
        ViewCompat.requestApplyInsets(scroll)
    }

    private fun ViewGroup.text(what: String, size: Float) = addView(TextView(context).apply { text = what; textSize = size; setPadding(0, size.toInt(), 0, size.toInt()) })
    private fun ViewGroup.button(what: String, action: () -> Unit) = addView(Button(context).apply { text = what; isAllCaps = false; isEnabled = !copying; setOnClickListener { action() } })

    /** Copia lo elegido sin parar la pantalla. `endings`: cómo puede acabar su nombre. */
    private fun copy(uri: Uri?, endings: List<String>, wrong: String, work: (Uri, String, String) -> Unit) {
        if (uri == null) return
        val name = nameOf(uri)
        val ending = endings.find { name.endsWith(it, ignoreCase = true) } ?: return show("«$name» $wrong.")
        copying = true
        show("Copiando «$name»…")
        thread {
            val note = runCatching { work(uri, name.dropLast(ending.length), ending) }.fold({ "Listo." }, { "No se ha podido copiar: ${it.message}" })
            runOnUiThread { copying = false; show(note) }
        }
    }

    /** Sin carpetas: acaba siendo el nombre de un archivo de la app. */
    private fun nameOf(uri: Uri): String = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        ?.use { if (it.moveToFirst()) it.getString(0) else null }.orEmpty().replace(Regex("[/\\\\]"), "_")

    private companion object { const val CHOSEN = "chosen" }
}
