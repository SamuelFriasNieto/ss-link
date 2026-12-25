# @ss-link/engine-pokemon-gen5

Motor Pokémon (5.ª generación): Blanco y Negro (capa `engine`: depende de `core`, `family-pokemon` y `system-nds`). **Solo lee** la memoria del juego.

Es otro motor que `pokemon-gen4` porque es otro programa: ni sus huellas ni sus estructuras valen aquí (ADR 0008). Un motor no importa otro: lo que sea de la consola y sirva a los dos pasa a `system-nds`.

- **Blanco y Negro son un programa y dos juegos**, como Diamante y Perla: `games/bw/game.json` tiene los números del programa y `versions/*.json`, los de cada ROM. Nunca «si es Negro». Lo que toques, pruébalo en los dos.
- `identifyGen5`: huella → código completo («no verificada») → prefijo `IRA`/`IRB`. Blanco 2 y Negro 2 (`IRD`, `IRE`) no son de este motor. Con solo el prefijo (otro idioma) no hay direcciones: el equipo se busca con `scanParty`, de la familia, y la posición y la Pokédex dicen que no se sabe.
- **Dos punteros fijos**, iguales en `IRAS` y en `IRBS`:
  - `savePointer` (`0x02146128`) señala a quien gestiona la partida guardada; en `+0x98` está el puntero a su copia, que tiene **la forma del archivo** (los desplazamientos de PKHeX valen tal cual). La hay desde la pantalla de título, con lo último guardado.
  - `gamePointer` (`0x02146208`) señala los datos del juego en marcha. Es nulo en el título, en la introducción y tras reiniciar con L+R+START+SELECT: por eso no hace falta distinguir una posición vieja.
  - Lo que señalan salió siempre en el mismo sitio (la copia de la partida en `0x0221BB6C`), en los dos juegos, con partida nueva y con «Continuar». Se sigue el puntero igualmente: está en memoria dinámica.
- `POSITION`: en `gamePointer` `+0x1C0`, el mapa (u32), X, **altura** y Z, en coma fija con la casilla en los 16 bits altos. La copia de la partida lleva lo mismo en `+0x19580`, pero solo cambia al guardar. En la familia, `x` es X e `y` es Z; la altura no se dice. El mundo es `unova`. Sin comprobar: los puentes y sitios donde no se anda por casillas.
- `PARTY`: en `+0x18E00` de la copia (`readParty5`).
- `POKEDEX`: en `+0x21600`: el número mágico, lo capturado en `+0x08` y lo visto en cuatro listas desde `+0x5C` (por sexo y variocolor). Se dan por vistas las de cualquiera de las cuatro.
- `GAME_TEXT` (`text.ts`, ADR 0042), de la ROM, con o sin datos de la versión. Los textos están en `a/0/0/2`: movimientos en el archivo 203, habilidades en el 182, objetos en el 54 y sitios en el 89 (`texts` en `game.json`, con cuántos lleva cada uno: con otro número da null). Comprobado solo en español; las descripciones tienen tantos textos como los nombres (202, 53 y 183), así que contar no las distingue. El sitio de cada mapa, en `a/0/1/2`: 48 bytes por mapa, el sitio en el byte `+0x1A`; el 0 es que no tiene (las salas de conexión: 150, 151 y 422). Todo es idéntico en `IRAS` e `IRBS`. Otros textos que harán falta: especies 70, tipos de entrenador 191 y nombres de entrenador 190 (comprimidos: `decodeMessages5` no los lee).
- **Lo demás no está hecho** y se declara en `NOT_YET` (`index.ts`): así la app dice por qué falta. Al hacer una capacidad, quítala de ahí.

## Pruebas con el juego

`src/testing.ts` tiene las ayudas de `tools/` con los nombres de las de `pokemon-gen4`; las que faltan se declaran con su motivo, y `tools/engines.ts` no compila si falta alguna.

No hace falta tener partida: `tools/headless/plan-blanco-negro.json` la fabrica desde un cartucho vacío (`docs/herramientas.md`, «Partidas para las pruebas»). Queda en la Ruta 1, con Tepig, la Pokédex, Poké Balls y la hierba al norte.

Comprobado en `IRAS` e `IRBS`: `headless` (Ruta 1, Pueblo Arcilla, dentro del laboratorio, de vuelta y tras reiniciar), `states`, y una sala de Blanco con Negro. En `IRAS`, además, una sala con SoulSilver y la hora fija de la consola.
