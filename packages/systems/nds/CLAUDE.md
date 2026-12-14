# @ss-link/system-nds

Sistema Nintendo DS (capa `system`, solo depende de `@ss-link/core`).

- `ndsSystem`: extensión `.nds`, región `main` de 4 MiB en `0x02000000`, sus dos pantallas dentro de la imagen (ADR 0022), cabecera con título (`0x00–0x0B`) y código del juego (`0x0C–0x0F`).
- `sound-pacing.ts` (ADR 0021): lleva el sonido a su ritmo aunque el juego vaya a otro, cambiando el programa de sonido de Nintendo en la copia en memoria de la ROM. Es código ARM escrito a mano: `src/test/arm.ts` lo ejecuta en los tests y lo compara con la fórmula original. Las ondas cuadradas se tocan como una muestra de 32 pasos, porque frenadas su temporizador no cabe en 16 bits (ADR 0023). Si no reconoce el programa entero, no toca nada. No queda sitio: el código nuevo ocupa todo el de las dos funciones que sustituye. Para comprobarlo con un juego real, `pnpm --filter @ss-link/tools sound`.
- `files.ts` (ADR 0035): los archivos de la ROM, leídos a trozos por el puerto `ROM` (`romFiles`: cabecera y tablas; `open` da un archivo que también se lee a trozos), y los formatos de Nintendo que llevan dentro: `openNarc` (paquetes: solo se lee su tabla y lo que se pide), `ncgr` (imágenes de 4 bits por píxel: sus baldosas) y `nclr` (paletas, a RGB de 8 bits). Lo que no cuadra es `null`, nunca basura. `@ss-link/system-nds/testing` construye ROMs y archivos de mentira para los tests.
- `overlays.ts` (ADR 0044): `openOverlay` da un trozo del código que el juego carga y descarga mientras funciona, por su número, ya descomprimido, y dónde lo carga.
- No sabe nada de juegos concretos. Nada de `node:*`, Electron ni DOM.
