# @ss-link/system-nds

Sistema Nintendo DS (capa `system`, solo depende de `@ss-link/core`).

- `ndsSystem`: extensión `.nds`, región `main` de 4 MiB en `0x02000000`, sus dos pantallas dentro de la imagen (ADR 0022), cabecera con título (`0x00–0x0B`) y código del juego (`0x0C–0x0F`).
- `sound-pacing.ts` (ADR 0021): lleva el sonido a su ritmo aunque el juego vaya a otro, cambiando el programa de sonido de Nintendo en la copia en memoria de la ROM. Es código ARM escrito a mano: `src/test/arm.ts` lo ejecuta en los tests y lo compara con la fórmula original. Las ondas cuadradas se tocan como una muestra de 32 pasos, porque frenadas su temporizador no cabe en 16 bits (ADR 0023). Si no reconoce el programa entero, no toca nada. No queda sitio: el código nuevo ocupa todo el de las dos funciones que sustituye. Para comprobarlo con un juego real, `pnpm --filter @ss-link/tools sound`.
- No sabe nada de juegos concretos. Nada de `node:*`, Electron ni DOM.
