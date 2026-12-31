# 0032. Núcleo melonDS DS propio que no dibuja el 2D de los fotogramas que no se ven

- Fecha: 2026-12-13
- Precisado por 0081: en macOS el núcleo se compila en cada Mac, con los mismos parches y alguno más.

## Contexto

Con el ADR 0027, la app solo prepara la imagen del último fotograma de cada tanda, pero el núcleo sigue dibujándolos todos.
libretro tiene una petición para decirle que no hace falta (`GET_AUDIO_VIDEO_ENABLE`, la 47) y melonDS DS 1.4.0 no la
consulta. El usuario, con un Ryzen 5 3600, quiere jugar a 4,5× y más.

Medido sin ventana, con el adaptador de este cambio y los hilos repartidos (ADR 0027), una copia de una partida de
SoulSilver España, en la habitación de casa, corriendo, 600 fotogramas por tanda y tres tandas:

| Núcleo | Dibujando todos | Dibujando 1 de cada 3 (la app a 3×) |
|---|---|---|
| melonDS DS 1.4.0 oficial (el que fija `pinned-core.mjs`) | ~3,47 ms (≈ 4,8×) | ~3,1 ms (≈ 5,4×) |
| `1.4.0-sslink.1` (compilado aquí, sin dibujar el 2D que no se ve) | ~3,45 ms (≈ 4,8×) | ~2,27 ms (≈ 7,3×) |

Compilado aquí sin cambios va igual que el oficial: la mejora viene de no dibujar el 2D. Vuelto a medir con la versión
final del parche, la que sigue esperando al hilo del 3D en cada línea: ~2,28 ms a 3×, lo mismo.

Antes, sin repartir los hilos, el DeSmuME de libretro (con JIT) tardaba en la misma escena un 50 % más que melonDS.

Sin dibujar el 3D el juego se cuelga: melonDS espera al hilo que lo dibuja.

## Decisión

- **Usamos un melonDS DS propio**, compilado desde el código oficial con dos parches que viven en `tools/core/melonds/`:
  - en melonDS, `GPU::SkipDraw2D`: mientras está puesto, el 2D no dibuja sus líneas ni sus sprites, **salvo mientras el
    juego usa la captura de pantalla de la DS**. La captura se hace al dibujar cada línea y escribe en la VRAM de la
    consola: sin ella, el juego cambiaría. Así el juego no nota la diferencia, y el 3D sigue igual. Los sprites de la
    primera línea del fotograma siguiente se preparan siempre, porque ese fotograma puede dibujarse. `capture.test.ts`
    lo comprueba con una ROM de prueba que captura en cada fotograma;
  - **cada línea sigue esperando al hilo del 3D.** melonDS dibuja el 3D en otro hilo, que avisa al terminar cada línea, y
    el 2D recoge un aviso por línea al componerla (`SoftRenderer::DrawScanline`, `GetLine`). Por eso el salto se hace
    dentro de `DrawScanline`, después de recoger la línea: si no se recogieran, los avisos se acumularían y en el
    siguiente fotograma que se ve el 2D cogería líneas que el 3D aún no ha pintado (franjas negras, que vimos con el
    juego real en la primera versión del parche). `skip-draw-3d.test.ts` lo comprueba con una ROM de prueba que pinta la
    pantalla con 200 polígonos en cada fotograma (con aquel parche fallaba: 181 líneas sin pintar);
  - en melonDS DS, antes de cada fotograma se pregunta `GET_AUDIO_VIDEO_ENABLE`. Si el frontend no quiere imagen, se pone
    `SkipDraw2D`, y si no contesta, se dibuja. La versión lleva el sufijo `-sslink.N` (`melonDS DS 1.4.0-sslink.1`).
- **De qué código sale lo fija `source.env`:** los commits de melonDS DS (el de la v1.4.0) y de melonDS (la rama que usa
  la 1.4.0, fijada a un commit), y el número de compilación `SSLINK_BUILD`. Cambiar cualquiera de ellos o un parche es
  otra versión.
- **Se compila como la oficial:** MSYS2 MINGW64 (`tools/core/melonds/build.sh`). El núcleo solo puede importar
  `KERNEL32`, `msvcrt`, `WS2_32` e `IPHLPAPI`: con otra biblioteca de C, la hora fija (ADR 0026) dejaría de funcionar.
  `build.sh` falla si no es así.
- **`.github/workflows/core.yml` lo compila y lo prueba** en cada PR que toque `tools/core/melonds/`: ejecuta los tests de
  `adapter-libretro-desktop` con ese núcleo. Al unir a `main`, publica la release `core-<versión>` si aún no existe, con
  `--latest=false` (la «última release» es la de la app, ADR 0016 y 0017). Una release del núcleo no se cambia nunca.
  Por eso un PR que cambia el núcleo sin subir su versión falla (`tools/release/core-version.mjs`), salvo que solo toque
  `build.sh` y quien mantiene el repositorio diga, con la etiqueta `core-unchanged`, que el núcleo sale igual.
- **El zip lleva lo que pide la GPL:** el DLL, su licencia, los parches y `FUENTES.txt` con los commits y cómo compilarlo.
- **`LibretroCore` contesta `GET_AUDIO_VIDEO_ENABLE`:** el sonido siempre, y la imagen solo si `runFrame(draw)` la pide
  (ADR 0027). Con el núcleo oficial no cambia nada, porque no pregunta.
- **La app lo usa a partir de que `tools/core/pinned-core.mjs` apunte a la release**, con sus huellas, como cualquier
  núcleo fijado. Se hizo en un cambio aparte, una vez publicada `core-1.4.0-sslink.1` y probada con una partida real de
  HeartGold. `CORE.source` dice en el aviso de licencias del instalador que lleva cambios y dónde está su código; con el
  oficial decía «sin modificar».

Precisa el ADR 0016: el núcleo sigue fijado por versión y huella, pero sale de este repositorio. Y el 0027: ahora el núcleo
también se ahorra dibujar los fotogramas que no se ven.

## Alternativas consideradas

- **Forks de melonDS y melonDS DS en GitHub:** son dos repositorios más que mantener, fuera de la puerta de revisión. Con
  los parches aquí, cada cambio al núcleo se revisa como cualquier otro.
- **Compilar el núcleo en cada ejecución de la integración continua:** cada vez tardaría de 15 a 30 minutos más, y el
  núcleo cambia muy de vez en cuando.
- **Cambiar a DeSmuME:** el de libretro iba un 50 % más lento que melonDS en la misma escena. Uno modificado podría ir
  más rápido, pero cambiar obligaría a rehacer el sonido a 1× (ADR 0021), la hora (ADR 0026) y
  los estados de guardado (ADR 0025).
- **Saltarse también el 3D:** el juego se cuelga.
- **Quedarse con el núcleo oficial:** a 3× gasta ~3,1 ms por fotograma; deja menos margen para ir más rápido o para un
  PC más lento.

## Consecuencias

- En la escena medida, a 3× el núcleo pasa de ~3,1 a ~2,27 ms por fotograma, alrededor de un 27 % menos. Solo se ha
  medido en interiores. A 1× no cambia nada: todos los fotogramas se ven.
- **Cada versión nueva de melonDS DS pide volver a aplicar los parches** (unas 20 líneas) y medir otra vez:
  `tools/core/melonds/LEEME.md` dice cómo. Si melonDS DS llegara a consultar `GET_AUDIO_VIDEO_ENABLE`, se podría volver al
  oficial.
- **En las escenas que usan la captura de pantalla** no se ahorra nada: esos fotogramas se dibujan enteros.
- Que la imagen salga bien con el juego de verdad hay que comprobarlo antes de cambiar `pinned-core.mjs`: en la
  integración continua no hay ROMs, solo las de prueba.
- La compilación no es idéntica bit a bit, porque las dependencias se bajan al compilar. Lo que manda es la huella del zip
  publicado.
- Publicamos un núcleo modificado: el código y los cambios van con él, como pide la GPL.
