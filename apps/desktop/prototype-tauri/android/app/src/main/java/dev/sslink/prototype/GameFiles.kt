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

    fun games(): List<String> = roms.listFiles().orEmpty().filter { it.extension == "nds" }.map { it.nameWithoutExtension }.sorted()
    fun rom(game: String) = File(roms, "$game.nds")
    /** Donde la busca y la guarda el motor. */
    fun save(game: String) = File(data, "saves/$game.sav")

    /** La carpeta que tiene dentro la de núcleos (`cores`), como la espera la app. Android solo instala las bibliotecas que empiezan por «lib». */
    fun resources(installed: String): File {
        val core = File(coreDir, "melondsds_libretro_android.so")
        core.delete() // la carpeta de instalación cambia con cada versión
        Os.symlink("$installed/libmelondsds.so", core.path)
        File(coreDir, "melondsds_libretro.dll").createNewFile() // el TypeScript mira que exista este nombre
        return coreDir.parentFile!!
    }

    companion object {
        /** Primero entero en otro archivo: si se corta a medias, no queda un juego o una partida rotos. */
        fun put(from: InputStream, to: File) {
            val part = File("${to.path}.part")
            from.use { input -> part.outputStream().use { input.copyTo(it, 1 shl 20) } }
            check(part.renameTo(to)) { "no se ha podido poner ${to.name}" }
        }
    }
}
