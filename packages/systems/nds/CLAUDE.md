# @ss-link/system-nds

Sistema Nintendo DS (capa `system`, solo depende de `@ss-link/core`).

- `ndsSystem`: extensión `.nds`, región `main` de 4 MiB en `0x02000000`, cabecera con título (`0x00–0x0B`) y código del juego (`0x0C–0x0F`).
- No sabe nada de juegos concretos. Nada de `node:*`, Electron ni DOM.
