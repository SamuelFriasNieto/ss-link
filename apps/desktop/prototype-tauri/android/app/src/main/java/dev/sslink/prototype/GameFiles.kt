package dev.sslink.prototype

import android.content.Context
import android.system.Os
import java.io.File
import java.io.InputStream

/** Los juegos y las partidas de la app: copias, en su carpeta privada. */
class GameFiles(context: Context) {
    private val roms = File(context.filesDir, "roms").apply { mkdirs() }
    private val coreDir = File(context.filesDir, "cores").apply { mkdirs() }
    val data = File(context.filesDir, "datos").apply { File(this, "saves").mkdirs() }

    fun games(): List<String> = roms.listFiles().orEmpty().filter { ".${it.extension}" in ENDINGS }.map { it.nameWithoutExtension }.sorted()
    /** El juego que se llama así, sea de la consola que sea. Null si no está. */
    fun rom(game: String): File? = ENDINGS.map { File(roms, "$game$it") }.find { it.exists() }
    /** Donde va un juego nuevo. `ending`: uno de ENDINGS. */
    fun newRom(game: String, ending: String) = File(roms, "$game$ending")
    /** Donde la busca y la guarda el motor. */
    fun save(game: String) = File(data, "saves/$game.sav")

    /** La carpeta que tiene dentro la de núcleos (`cores`), como la espera la app. Android solo instala las bibliotecas que empiezan por «lib». */
    fun resources(installed: String): File {
        for (name in CORES) {
            val core = File(coreDir, "${name}_libretro_android.so")
            core.delete() // la carpeta de instalación cambia con cada versión
            val named = File(coreDir, "${name}_libretro.dll") // el TypeScript mira que exista este nombre
            named.delete()
            if (!File("$installed/lib$name.so").exists()) continue // esta APK se hizo sin él
            Os.symlink("$installed/lib$name.so", core.path)
            named.createNewFile()
        }
        return coreDir.parentFile!!
    }

    companion object {
        /** DS y 3DS. */
        val ENDINGS = listOf(".nds", ".3ds", ".cci")
        private val CORES = listOf("melondsds", "azahar")

        /** Primero entero en otro archivo: si se corta a medias, no queda un juego o una partida rotos. */
        fun put(from: InputStream, to: File) {
            val part = File("${to.path}.part")
            from.use { input -> part.outputStream().use { input.copyTo(it, 1 shl 20) } }
            check(part.renameTo(to)) { "no se ha podido poner ${to.name}" }
        }
    }
}
