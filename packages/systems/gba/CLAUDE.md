# @ss-link/system-gba

Sistema Game Boy Advance (capa `system`, solo depende de `@ss-link/core`).

- `gbaSystem`: extensión `.gba`, una pantalla de 240×160, sin táctil, joystick ni botones X e Y (`withoutXY`): mGBA usa esos dos como turbo de A y de B, así que la app no se los manda. La cabecera tiene que llevar `0x96` en `0xB2`: así una ROM de otra cosa con esa extensión da null.
- `clockSetInGame`: algunos juegos cuentan desde la hora que el jugador pone dentro de ellos, y la app avisa de ello en Opciones (ADR 0026).
- **Una sola región, `main`, con huecos** (ADR 0074), de `0x02000000` a `0x0A000000`: 256 KB de RAM en `0x02000000`, 32 KB en `0x03000000` y la ROM desde `0x08000000`. Pide siempre un trozo: la región entera es null, y uno que se salga de una zona, también.
- **El código está en la ROM y se cambia ahí**, con `writeCode`. Los estados guardados no llevan la ROM: al cargar uno, la RAM vuelve atrás y lo cambiado en la ROM se queda. `checkpoint` sí deshace las dos.
- **No hay memoria hasta el primer fotograma**: mGBA monta entonces la consola. Antes, todo es null.
- `sound-pacing.ts` (ADR 0021): lleva el sonido a su ritmo aunque el juego vaya a otro, cambiando el programa de sonido de Nintendo en la copia de la ROM que se le da al emulador. Es código ARM escrito a mano: `src/test/arm.ts` lo ejecuta en los tests. **Ocupa los últimos 476 bytes de la ROM**: otro código que se ponga en ella va antes. También son suyos los cuatro bytes de `0x03007FE0`. Los canales del chip los frena el núcleo, desde la versión `-sslink.2` (`tools/core/mgba`): con otra sonarían acelerados. Si no reconoce el programa, o la ROM pasa de 16 MB, no toca nada. Con un juego real, `pnpm --filter @ss-link/tools sound`.
- `tiles.ts`: los dibujos de la consola (`drawTiles`, baldosas de 8×8 a medio byte por píxel) y sus colores de 15 bits (`rgb15`).
- No sabe nada de juegos concretos. Nada de `node:*`, Electron ni DOM.
