# Núcleo de GBA: mGBA (ADR 0080)

mGBA para libretro, con un parche. Lo compilamos nosotros porque la descarga oficial cambia cada noche con la misma
dirección, y el núcleo va fijado por su huella (ADR 0016).

| Archivo | Qué es |
|---|---|
| `source.env` | De qué código sale: el repositorio, el commit y el número de compilación (`SSLINK_BUILD`) |
| `patches/01-psg-slowdown.patch` | Los cuatro canales de sonido del chip, más despacio cuando el juego lo pide |
| `build.sh` | Lo compila (MSYS2 MINGW64) y lo empaqueta con su licencia, los parches y `FUENTES.txt` |

## El sonido del chip, más despacio

Quien escribe es el juego, con el código que le ponemos en la copia de la ROM (ADR 0021): 16 bits en `0x0400008C`, que la
consola no usa. Dicen cuántas veces más despacio van los cuatro canales (tono, volumen que sube o baja, barrido y
duración), en cuartos: 4 es lo normal, 16 es cuatro veces más despacio y 2, el doble de deprisa. Con 0, o con más de 64,
van como siempre. El sonido que mezcla el juego (los canales de muestras) no cambia. No se guarda en los estados: se queda
como estaba hasta que el juego lo vuelva a escribir. Al reiniciar, vuelve a lo normal.

## Quién lo compila

`.github/workflows/core-mgba.yml` lo compila y lo prueba en cada PR que toque esta carpeta, y al unirlo a `main` publica
la release `core-mgba-<versión>`. Una versión publicada no se cambia nunca. La app usa el que fija
`tools/core/pinned-core.mjs`, en otro cambio.

Si un PR solo cambia `build.sh` y el núcleo sale igual, no hace falta subir `SSLINK_BUILD`: quien mantiene el repositorio
le pone la etiqueta `core-unchanged` y relanza el job que falló.

Las pruebas (`mgba.test.ts`, `mgba-memory.test.ts` y `mgba-sound.test.ts`, del adaptador) comprueban que el núcleo carga, que es el nuestro, que
ejecuta un programa hecho allí mismo y que su memoria se lee, se cambia y vuelve atrás, y que el sonido del chip se frena. Un juego de verdad se prueba a mano, con el núcleo que deja el PR.

## Compilarlo en tu PC

1. Instala [MSYS2](https://www.msys2.org/) y, en su consola **MINGW64**:
   `pacman -S --needed git mingw-w64-x86_64-toolchain mingw-w64-x86_64-cmake mingw-w64-x86_64-ninja`
2. Desde la raíz de ss-link, en esa consola: `tools/core/mgba/build.sh`
   El resultado queda en `%LOCALAPPDATA%\sslink-core-gba\out`. Se le puede pasar otra carpeta, que **se vacía entera**:
   tiene que no existir o haberla creado `build.sh`.
3. Para probarlo, copia `pkg/mgba_libretro.dll` de esa carpeta en `cores/`.

## Pasar a otra versión de mGBA

1. En `source.env`, el commit y `MGBA_VERSION`, y `SSLINK_BUILD` a 1. Si un parche no se aplica, `build.sh` falla: rehazlo sobre el código nuevo.
2. Pruébala con una copia de una partida real.
3. Une el cambio: se publica la release. Después, en otro cambio, apunta `pinned-core.mjs` a ella con sus huellas.
