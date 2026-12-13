# Núcleo melonDS DS propio que no dibuja el 2D de los fotogramas que no se ven

- Fecha: 2026-12-13
- Estado: propuesta
- Precisa: ADR 0016 (núcleo fijado) y ADR 0027 (el juego acelerado mantiene la velocidad)

## Problema

El usuario, con un Ryzen 5 3600, quiere jugar a 4,5× y más, y nota caídas al acelerar. El ADR 0027 ya evita preparar en la app la imagen de los fotogramas que no se ven, pero el núcleo
la sigue dibujando: libretro tiene una petición para decirle que no lo haga (`GET_AUDIO_VIDEO_ENABLE`, la 47), y melonDS DS
no la consulta.

## Lo que se midió (2026-12-13)

Sin ventana, con una copia de la partida de SoulSilver España, en la habitación de casa con el menú abierto, 600
fotogramas corriendo y varias tandas. Ryzen 5 3600.

Corregido tras escribir esta propuesta: las primeras medidas del «oficial» se hicieron con otro DLL que había en `cores/`.
Con el que fija `pinned-core.mjs`, sobre `main` (hilos repartidos, ADR 0027):

| Núcleo | Dibujando todos | Dibujando 1 de cada 3 (la app a 3×) |
|---|---|---|
| melonDS DS 1.4.0 oficial | ~3,47 ms (≈ 4,8×) | ~3,1 ms (≈ 5,4×) |
| Compilado aquí con los parches (`1.4.0-sslink.1`) | ~3,45 ms (≈ 4,8×) | ~2,27 ms (≈ 7,3×) |

Compilado aquí sin cambios va igual que el oficial. DeSmuME de libretro (con JIT) iba un 50 % más lento que melonDS en la
misma escena.

- La imagen de un fotograma dibujado tras otros sin dibujar es la correcta.
- Sin dibujar el 3D el juego se cuelga (melonDS espera al hilo que lo dibuja): eso no se toca.
- El DLL compilado depende de las mismas bibliotecas que el oficial (`KERNEL32`, `msvcrt`, `WS2_32`, `IPHLPAPI`).

## Cómo lo hace LinkCable (referencia)

Usa DeSmuME, compilado por ellos para Windows (con perfil de optimización y una versión para AVX2). Cada fotograma se emula
diciéndole si tiene que dibujar (`_runFrame(dibujar, …)` en su `play.js`): al ir acelerado solo dibuja el último de cada
tanda, y si el PC no llega dibuja uno de cada 2 o 3. Publican su código y sus cambios al emulador. Fuentes: su
`emulador/README.txt`, las novedades del 22 de noviembre y del 3 y el 6 de diciembre de 2026, y `play-DJs29mr9.js`,
bajados el 2026-12-13.

## Decisión

### 1. El núcleo: parches en `tools/core/melonds/`

- `patches/melonDS-skip-2d.patch`: una bandera en `GPU.cpp` que, puesta, no dibuja las líneas ni los sprites del 2D. El
  3D se dibuja siempre.
- `patches/melonds-ds-audio-video-enable.patch`: antes de cada fotograma, `core.cpp` pregunta la 47; si el frontend no
  quiere imagen, pone la bandera. Si la petición no tiene respuesta, se dibuja como siempre. El mismo parche deja añadir
  un sufijo a la versión de Release (`MELONDSDS_VERSION_SUFFIX` en `CMakeLists.txt`), así que el núcleo se presenta como
  `melonDS DS 1.4.0-sslink.1`: lo dice `coreVersion()` y queda apuntado en cada estado de guardado (ADR 0025).
- `build.sh`: melonDS DS en el commit de la v1.4.0 (`f394adbacb5722ee97c1b37c8064da9a25818310`) y melonDS fijado a un
  commit (`16f127dbb587a73371827ce79689c5d237c4b59b`, hoy la cabeza de la rama `jtg/fix-uninitialized-opengl` que usa la
  1.4.0 oficial). Aplica los parches y compila como la oficial: MSYS2 MINGW64, CMake, Ninja, Release. Usa el Git de Windows
  para las dependencias y una carpeta de trabajo de ruta corta (si no, las rutas pasan de 260 caracteres).
- Comprueba que el DLL solo importa `KERNEL32`, `msvcrt`, `WS2_32` e `IPHLPAPI`. Con otra biblioteca de C la hora fija
  (ADR 0026) dejaría de funcionar sin avisar.
- Empaqueta un zip con el DLL, `melondsds-LICENSE.txt`, los parches y `FUENTES.txt` (los commits y cómo compilarlo), como
  pide la GPL.
- Versión: `1.4.0-sslink.1`. Cambiar cualquiera de los dos commits o de los parches sube el último número.
- `LEEME.md`: cómo actualizar a otra versión de melonDS DS (volver a aplicar los parches, fijar commits, repetir la medida).

### 2. Integración continua: `.github/workflows/core.yml`

- En un PR que toque `tools/core/melonds/**` o el propio `core.yml`: compila, ejecuta los tests de
  `adapter-libretro-desktop` con ese DLL en `cores/` y deja el zip como artefacto. No publica nada.
- Al unir a `main`: si la release `core-1.4.0-sslink.1` no existe, la crea con el zip y su SHA-256. Publicar sigue
  dependiendo de que la persona decida unir (ADR 0017).

### 3. El adaptador contesta la petición 47

`LibretroCore` ya guarda `drawing` (ADR 0027). Se añade `GET_AUDIO_VIDEO_ENABLE` (47, con la marca de experimental):
responde sonido siempre y vídeo según `drawing`. Con el núcleo oficial no cambia nada, porque no pregunta.

### 4. En dos pasos

1. **Esta rama** (`perf/nucleo-propio`): los parches, `build.sh`, `LEEME.md`, `core.yml`, el adaptador y el ADR 0032.
   `pinned-core.mjs` sigue en el núcleo oficial.
2. **Tras unir y publicarse el núcleo**: un PR cambia `pinned-core.mjs` (URL, versión, huellas) y se prueba con una copia
   de una partida real en interiores, exteriores y combates, a 1×, 3× y 4×. Si algún efecto se ve mal, no se cambia y se
   investiga.

## Tests

- **Adaptador**, con el DLL real (se saltan si no hay `cores/melondsds_libretro.dll`):
  - La respuesta a la 47 lleva vídeo solo cuando `runFrame(true)` (se comprueba llamando a la petición como lo haría el
    núcleo, sin depender de cuál esté en `cores/`).
  - Si la versión del núcleo contiene `-sslink`, el núcleo pregunta la 47 en cada fotograma. Con el oficial esa parte se
    salta; en `core.yml` siempre se ejecuta.
  - Con la ROM mínima de los tests (`idleRom`), un fotograma dibujado tras otros sin dibujar trae imagen y el juego sigue.
    Es solo una prueba de humo: esa ROM deja la pantalla en negro. Que la imagen salga bien en el juego de verdad se
    comprueba en el paso 2, con la partida real, porque en la integración continua no hay ROMs.
- **Compilación**: `build.sh` falla si el DLL importa algo fuera de la lista.
- **`pinned-core.mjs`** (paso 2): sus tests de huellas siguen igual.

## Documentación

- ADR 0032 (con `/adr`): núcleo propio con parches en `tools/core/melonds`. Precisa el 0016 (de dónde sale el núcleo) y el
  0027 (ahora el núcleo también se ahorra el 2D). Alternativas: forks en GitHub, compilar en cada ejecución de la
  integración continua, DeSmuME (medido, más lento), quedarse con el oficial.
- `CLAUDE.md` del adaptador: la petición 47.
- README: compilar el núcleo en local es opcional; `pnpm fetch-core` sigue siendo lo normal.

## Riesgos

- **Efectos que usan la imagen del fotograma anterior** (la captura de pantalla de la DS). Se comprueba en el paso 2 antes
  de cambiar `pinned-core.mjs`.
- **Compilación no idéntica bit a bit**: las dependencias se descargan al compilar. Se fijan los commits, y lo que manda es
  la huella del DLL publicado.
- **Mantenimiento**: cada versión nueva de melonDS DS pide volver a aplicar los parches. Son unas 20 líneas; se puede
  proponer la petición 47 a melonDS DS y, si la aceptan, volver al oficial.

## Fuera de alcance

- Saltarse el 3D.
- Compilar con optimizaciones para procesadores concretos (AVX2, perfil de uso).
- Cambiar `pinned-core.mjs` (paso 2, otro PR).
