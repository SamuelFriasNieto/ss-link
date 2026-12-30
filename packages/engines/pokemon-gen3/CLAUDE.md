# @ss-link/engine-pokemon-gen3

Motor Pokémon (3.ª generación): Esmeralda (capa `engine`: depende de `core`, `family-pokemon` y `system-gba`). **Solo lee**: `PARTY`, `POSITION` y `POKEDEX`, de la memoria, y `GAME_TEXT`, `SPRITES` y `LEARNSETS`, de la ROM. Lo demás está en `NOT_YET`, con su motivo (#486 a #492). Solo está en la app de desarrollo y en las herramientas (`pluginsFor`).

- **Las versiones son datos** (`versions/*.json`): `BPES` y `BPEE`. Las direcciones de RAM son las mismas en las dos; las de la ROM, no siempre. Nunca «si es la española». Rojo Fuego, Rubí y los demás son otros programas: cuando entren, lo que cambie de `program` (`game.ts`) pasará a ser dato de cada uno.
- `identifyGen3`: huella → código completo («no verificada») → prefijo `BPE`, sin datos. Con el código solo no basta: `sameProgram` (el `confirm` del ADR 0008) mira en la ROM que el código del juego nombre cada dirección que leemos donde dice `usedAt`. **Una dirección nueva en los datos lleva su `usedAt`**: un sitio del código del juego, no de una tabla.
- **`mapHeader` dice si se ha entrado en la partida**: es cero hasta el primer mapa. No valen ni el mapa (antes de empezar da 0.0), ni la partida (en el título ya está cargada), ni `callback1` (se anula también dentro del juego, al poner el reloj).
- **Los bloques de la partida cambian de sitio** al entrar en un combate, entre otras cosas, y el puntero cambia antes que la copia: leído entonces, sale la posición de hace un rato. Mientras lo hace, el juego no tiene rutina de VBlank (`main + 0x0C`). Todo lo que se lea de ellos pasa por `steady`, que entonces da lo último que se leyó.
- Al salir de un mapa por arriba o por la izquierda, la casilla es -1 un instante: también vale la anterior.
- El equipo está siempre en el mismo sitio, y en combate es el que lucha. La Pokédex va por el número nacional.
- El mapa es `grupo << 8 | número`.
- **Las tablas de la ROM** (`cartridge.ts`) se encuentran por los punteros del propio juego, nunca con su dirección en los datos. La ROM lleva en `0x100` una cabecera con los de sus datos (`cartridge.tables`, en `game.ts`), igual en las dos versiones. A las que no están en ella se llega por el sitio del código que las nombra (`namedAt`, en `versions/*.json`). `namedAt` no confirma el programa, como hace `usedAt`: si una ROM modificada mueve la tabla, se sigue el puntero.
- Los iconos y las listas por nivel van por el número de la especie en el juego (`internalSpecies3`). Los textos llevan dibujos que no son letras («POKéBLOCK», la «er» de «1.er»): están en `GLYPHS`.
- Los ascensores y las salas de conexión no tienen sitio: `place` da null.
- Se prueba con `tools/emerald`, que juega sola en las dos versiones (docs/herramientas.md).
- `src/testing.ts` (`/testing`): las direcciones que usa `tools/emerald` para jugar, aparte de las de los datos. Las herramientas no pueden llevarlas ellas (`tools/layers`).
