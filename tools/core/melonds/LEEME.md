# Núcleo propio: melonDS DS con parches (ADR 0032)

ss-link usa melonDS DS con dos cambios pequeños. Cuando la app dice, con la petición de libretro
`GET_AUDIO_VIDEO_ENABLE`, que no va a enseñar un fotograma, el núcleo no dibuja su 2D. Al ir acelerado, la ventana solo
enseña uno de cada varios fotogramas, así que el juego va bastante más rápido. El 3D se dibuja siempre: sin él, el juego
se cuelga. Y mientras el juego usa la captura de pantalla de la DS, el 2D también: la captura se hace al dibujar y escribe
en la VRAM de la consola, así que el juego no nota la diferencia (`capture.test.ts` del adaptador lo comprueba).

| Archivo | Qué es |
|---|---|
| `source.env` | De qué código sale: los dos repositorios, sus commits y el número de compilación (`SSLINK_BUILD`) |
| `patches/melonDS-skip-draw-2d.patch` | En melonDS: `GPU::SkipDraw2D`, que deja sin componer las líneas y sin dibujar los sprites del 2D. Cada línea sigue esperando al hilo del 3D: sin esa espera salen franjas negras en el siguiente fotograma que se ve (`skip-draw-3d.test.ts` del adaptador) |
| `patches/melonds-ds-audio-video-enable.patch` | En melonDS DS: pregunta `GET_AUDIO_VIDEO_ENABLE` antes de cada fotograma, y el sufijo `-sslink.N` de la versión |
| `build.sh` | Lo compila como la versión oficial (MSYS2 MINGW64) y lo empaqueta con su licencia, los parches y `FUENTES.txt` |

## Quién lo compila

Lo normal es no compilarlo: `pnpm fetch-core` baja el núcleo que fija `tools/core/pinned-core.mjs`.
`.github/workflows/core.yml` lo compila y lo prueba en cada PR que toque esta carpeta, y al unirlo a `main` publica la
release `core-<versión>`. Una versión publicada no se cambia nunca.

Si un PR solo cambia `build.sh` y el núcleo sale igual, no hace falta subir `SSLINK_BUILD`: quien mantiene el repositorio
le pone la etiqueta `core-unchanged` y relanza el job que falló.

## Compilarlo en tu PC

1. Instala [MSYS2](https://www.msys2.org/) y, en su consola **MINGW64**:
   `pacman -S --needed git pkgconf mingw-w64-x86_64-toolchain mingw-w64-x86_64-cmake mingw-w64-x86_64-ninja`
2. Necesitas también Git para Windows (CMake lo usa para bajar las dependencias). Si no está en
   `C:/Program Files/Git/cmd/git.exe`, pon su ruta en `GIT_FOR_CMAKE`.
3. Desde la raíz de ss-link, en la consola MINGW64: `tools/core/melonds/build.sh`
   El resultado queda en `%LOCALAPPDATA%\sslink-core\out`. Se le puede pasar otra carpeta de trabajo como argumento:
   - **se vacía entera en cada compilación**, así que tiene que ser una que no exista (o una que ya creó `build.sh`, que
     deja dentro la marca `.sslink-core`); con cualquier otra, se niega;
   - tiene que tener una ruta corta: si pasa de unos 40 caracteres, las rutas de dentro superan las 260 de Windows.
4. Para probarlo en la app, copia `b/src/libretro/melondsds_libretro.dll` de la carpeta de trabajo en `cores/`.
   `pnpm fetch-core` lo volverá a cambiar por el fijado.

`build.sh` se niega a empaquetar un núcleo que importe otras bibliotecas que las del oficial: con otra biblioteca de C
que `msvcrt.dll`, la hora fija del juego (ADR 0026) dejaría de funcionar sin avisar.

## Pasar a otra versión de melonDS DS

1. En `source.env`, el commit de la versión nueva de melonDS DS y el de melonDS que usa (mira `fetch_dependency(melonDS …)`
   en su `cmake/FetchDependencies.cmake`: si es una rama, fíjala al commit de ese momento). Vuelve `SSLINK_BUILD` a 1.
2. Compila. Si un parche no se aplica, rehazlo sobre el código nuevo: son pocas líneas.
3. Mide con una partida real, a 1× y acelerado, en interiores, exteriores y combates: que la imagen salga bien y la
   velocidad.
4. Une el cambio: `core.yml` publica la release. Después, en otro cambio, apunta `pinned-core.mjs` a ella con sus
   huellas.

Cambiar solo un parche, o el commit de melonDS, es otra versión: sube `SSLINK_BUILD`.
