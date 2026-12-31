# Los núcleos en macOS (ADR 0081)

No hay ninguno que bajar: cada Mac compila los suyos. Lo hace `pnpm fetch-core`, la primera vez y cuando cambia algo de lo
que depende uno de ellos; los otros no los toca. El de 3DS tarda unos minutos y los demás, menos de uno. Hacen falta las
herramientas de Xcode 15 o posteriores (`xcode-select --install`) y CMake (`brew install cmake`).

Salen del mismo código que los de Windows, que está fijado en el `source.env` de cada uno, con los mismos parches. Manda esa
receta y no `pinned-core.mjs`: cuando cambia en `main`, un Mac lleva ese núcleo antes que Windows, que espera a que se publique.
Encima van los parches de aquí, que hacen dentro del núcleo lo que en Windows hace la app desde fuera, o arreglan lo que solo
pasa en un Mac:

| Parche | Qué hace |
|---|---|
| `melonds/patches/melonDS-jit-write-protect.patch` | Quien abre la memoria del JIT para escribir la vuelve a cerrar antes de salir. En Apple Silicon ese permiso es de todo el hilo y lo comparte con el JIT de JavaScript: si se queda abierto, Electron se cae al volver del núcleo (`libretro.electron.test.ts` del adaptador) |
| `melonds/patches/melonDS-opengl-vertex-fraction.patch` | A más resolución, melonDS redondea cada vértice a un píxel, y entre dos polígonos que se tocan queda una raya por la que se ve lo que hay detrás: en la hierba alta de HeartGold, por ejemplo. Guarda la fracción (`hd-seams.test.ts`) |
| `melonds/patches/melonDS-opengl-gaps.patch` | Con el anterior aún queda algún punto negro suelto en el suelo. Dibuja también los bordes de los polígonos, solo donde se ve el fondo (`hd-seams.test.ts`) |
| `melonds/patches/melonDS-opengl-final-pass.patch` | A más resolución, la niebla y los contornos se calculan leyendo la escena ya pintada. melonDS la lee mientras dibuja en ella, que OpenGL no lo define, y en un Mac sale la escena vacía: sin niebla en la Ruta Victoria, por ejemplo (`hd-effects.test.ts`) |
| `melonds/patches/melonDS-opengl-edge-marking.patch` | Los contornos negros de los objetos, que a 1× y en Windows están y el modo `opengl` de melonDS no dibuja (`hd-effects.test.ts`). Alguno sale de más: la DS solo mira los bordes de los polígonos, y esto, todos los píxeles. Necesita el anterior, y se puede quitar sin tocar los demás |
| `melonds/patches/melonds-ds-clock-and-opengl.patch` | `sslink_set_zone` fija la zona horaria con la que lee la hora (ADR 0026), y `sslink_gl_proc`, `sslink_gl_framebuffer` y `sslink_set_gl_framebuffer` son las funciones de OpenGL que pide libretro (ADR 0070) |
| `melonds/patches/melonds-ds-pinned-libraries.patch` | Las bibliotecas que se bajan al compilar, por su commit entero. melonDS DS las pide por etiqueta o por el principio del commit, y las dos cosas se pueden mover; en Windows no importa, porque se reparte un binario fijado por su huella |
| `azahar/patches/moltenvk.patch` | macOS no trae Vulkan: usa MoltenVK, que dibuja con Metal y va a su lado. Si no está, rechaza el juego como sin Vulkan 1.1 |
| `azahar/patches/exports.patch` | Deja a la vista las funciones `sslink_*`: en macOS solo salen las de una lista |
| `mgba/patches/clock.patch` | `sslink_set_zone`, como en el de DS |

`azahar/moltenvk.env` dice qué MoltenVK es, con su huella: la misma versión que usa Azahar, ya compilada, de sus releases.

## Al cambiar la versión de un núcleo

**La integración continua no mira nada de esto**: corre en Windows. Con la versión nueva en su `source.env`, en un Mac:

1. `pnpm fetch-core`. Si un parche no se aplica, falla y dice cuál: rehazlo sobre el código nuevo. En el de las bibliotecas,
   mira también si melonDS DS baja alguna más.
2. Los tests del adaptador: `pnpm --filter @ss-link/adapter-libretro-desktop test`. Si a más resolución ya no se abre OpenGL,
   fallan `hd-seams.test.ts` y `hd-effects.test.ts`; `hd.test.ts` y `hd-save.test.ts` solo se saltan.
3. Si es Azahar, que `azahar/moltenvk.env` siga siendo la versión de su `CMakeModules/DownloadExternals.cmake`.
