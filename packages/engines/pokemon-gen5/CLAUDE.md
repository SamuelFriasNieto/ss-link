# @ss-link/engine-pokemon-gen5

Motor Pokémon (5.ª generación): Blanco y Negro (capa `engine`: depende de `core`, `family-pokemon` y `system-nds`). Solo `overworld/` escribe en el juego; lo demás lee.

Es otro motor que `pokemon-gen4` porque es otro programa: ni sus huellas ni sus estructuras valen aquí (ADR 0008). Un motor no importa otro: lo que sea de la consola y sirva a los dos pasa a `system-nds`.

- **Blanco y Negro son un programa y dos juegos**, como Diamante y Perla: `games/bw/game.json` tiene los números del programa y `versions/*.json`, los de cada ROM. Nunca «si es Negro». Lo que toques, pruébalo en los dos.
- `identifyGen5`: huella → código completo («no verificada») → prefijo `IRA`/`IRB`. Blanco 2 y Negro 2 (`IRD`, `IRE`) no son de este motor. Con solo el prefijo (otro idioma) no hay direcciones: el equipo se busca con `scanParty`, de la familia, y la posición y la Pokédex dicen que no se sabe.
- **Tres punteros fijos**, iguales en `IRAS` y en `IRBS` (el tercero, `battlePointer`, en `BATTLE`):
  - `savePointer` (`0x02146128`) señala a quien gestiona la partida guardada; en `+0x98` está el puntero a su copia, que tiene **la forma del archivo** (los desplazamientos de PKHeX valen tal cual). La hay desde la pantalla de título, con lo último guardado.
  - `gamePointer` (`0x02146208`) señala los datos del juego en marcha. Es nulo en el título, en la introducción y tras reiniciar con L+R+START+SELECT: por eso no hace falta distinguir una posición vieja.
  - Lo que señalan salió siempre en el mismo sitio (la copia de la partida en `0x0221BB6C`), en los dos juegos, con partida nueva y con «Continuar». Se sigue el puntero igualmente: está en memoria dinámica.
- `POSITION`: en `gamePointer` `+0x1C0`, el mapa (u32), X, **altura** y Z, en coma fija con la casilla en los 16 bits altos. La copia de la partida lleva lo mismo en `+0x19580`, pero solo cambia al guardar. En la familia, `x` es X e `y` es Z; la altura no se dice. El mundo es `unova`. En los sitios donde no se anda por casillas, es la casilla en la que caes.
- `PARTY`: en `+0x18E00` de la copia (`readParty5`).
- `POKEDEX`: en `+0x21600`: el número mágico, lo capturado en `+0x08` y lo visto en cuatro listas desde `+0x5C` (por sexo y variocolor). Se dan por vistas las de cualquiera de las cuatro.
- `GAME_TEXT` (`text.ts`, ADR 0042), de la ROM, con o sin datos de la versión. Los textos están en `a/0/0/2`: movimientos en el archivo 203, habilidades en el 182, objetos en el 54 y sitios en el 89 (`texts` en `game.json`, con cuántos lleva cada uno: con otro número da null). Comprobado solo en español; las descripciones tienen tantos textos como los nombres (202, 53 y 183), así que contar no las distingue. El sitio de cada mapa, en `a/0/1/2`: 48 bytes por mapa, el sitio en el byte `+0x1A`; el 0 es que no tiene (las salas de conexión: 150, 151 y 422). Todo es idéntico en `IRAS` e `IRBS`. Otros textos que harán falta: especies 70, tipos de entrenador 191 y nombres de entrenador 190 (comprimidos).
- `romStore` (`rom-files.ts`): lo que lee de la ROM una capacidad, una sola vez (cada una tiene el suyo). Lo que no cuadra es null. Todos los paquetes son idénticos en `IRAS` e `IRBS`, menos el de los salvajes.
- `species.ts`: la ficha de una especie (`a/0/1/6`) dice dónde están los datos de sus formas (`+0x1C`), dónde sus iconos (`+0x1E`), cuántas formas tiene (`+0x20`) y si comparten icono (`+0x21`, bit `0x80`).
- `SPRITES` (`sprites.ts`, ADR 0035): `a/0/0/7`, la paleta en el archivo 0 y, desde el 7, dos archivos por icono: el normal y el de la hembra, que solo existe en 521, 592 y 593. El 650 es el huevo, el 651 el de Manaphy y del 652 en adelante las formas. Qué paleta lleva cada uno es la tabla de `0x0209E45C` del ARM9, copiada en `icons.palettes` (`game.json`).
- `LEARNSETS` (`learnsets.ts`, ADR 0066): las listas en `a/0/1/8`, los movimientos en `a/0/2/1` y sus descripciones en el archivo de textos 202. Las 649 especies y las 13 formas con lista propia coinciden con las de PKHeX.
- `BATTLE` (`battle.ts`, ADR 0024): `battlePointer` (`0x021F6358`) señala el módulo del combate; su puntero a sí mismo (`+0xC8`) deja de cuadrar al acabar. Los datos de cada combatiente son los de la copia que se enseña; la de `+0x1B0` va por delante. Comprobado en los dos juegos contra N con seis Pokémon, que no saca en orden, y con salvajes; en doble, triple y rotatorio, solo en `IRAS` y con la regla cambiada en una copia de la ROM. **Sin comprobar**: con un compañero o contra dos entrenadores. Contra otra persona y en el Metro Batalla dice que no se sabe leer.
- `zones.ts`: la tabla de zonas (`a/0/1/2`), que dice de cada mapa sus guiones (`+0x06`), su tabla de salvajes (`+0x14`), sus eventos (`+0x16`) y su sitio.
- `WILD_ENCOUNTERS` (`wild/`, ADR 0060): las tablas de `a/1/2/6`, de `0xE8` bytes, o cuatro seguidas si cambian con la estación. Es el único paquete de los que se leen que no es igual en los dos juegos. La estación está en lo que señala `gamePointer` `+0x1C`, en `+0x1C4`: es la de la partida, no la del reloj. Los enjambres (`outbreaks` de la versión: mapa y especie, copiados del trozo 21, `0x021D8DA4` en Blanco y `0x021D8DAC` en Negro) los hay desde la marca 2400; el de hoy es el byte `+0x21B30` de la partida, y sale el 40 % de las veces en la hierba normal.
- `MAP_ITEMS` (`items/`, ADR 0067): los eventos de cada mapa están en `a/1/2/5` (carteles de `0x14` bytes y personajes de `0x24`) y los guiones en `a/0/5/7`. El guion 7000+n de un personaje es el objeto n del archivo 864; el 8000+n de un cartel, el oculto n del 865. Los guiones que dan un objeto y lo apuntan son los de `items.give` (`game.json`); el 10110 no apunta nada y no se lee. Las marcas de la partida, en `+0x2037C`. Cogidos en los dos juegos uno del suelo, uno oculto y dos regalos.
- **El mapa** (`overworld/`, ADR 0028): `OVERWORLD` y `ON_SCREEN`. Es la única parte que ejecuta código en el juego. Todo lo de `field.ts` es igual en `IRAS` e `IRBS`.
  - `game-code.ts`: las funciones, por su huella. Están en trozos que se cargan con el mapa: se buscan con uno en marcha.
  - `field.ts`: el mapa en marcha y sus personajes (64 huecos de `0x100`). Las marcas van en dos palabras; `MORE.unsaved` es la que los deja fuera de la partida, y **ninguno nuestro puede existir sin ella**. `offGrid`: hay sitios sin casillas; allí manda `position`, no la casilla.
  - `overworld.ts`: a quién crear, mover o quitar. No se crea a nadie en un mapa hasta que el jugador ha podido moverse en él. `MARK.stays` evita que el juego los quite al cruzar de zona; por una puerta los quita a todos.
  - `mounts.ts`: los Pokémon de Surf. Se quitan **antes** que su personaje: el efecto sigue escribiendo en su hueco.
  - `room.ts`: lo nuestro en la memoria libre, `0x80` bytes delante de lo de `GameCaller`. Si añades un bloque, no lo pises.
  - Hay un tope de dibujos distintos cargados: al pasarlo, de los nuevos solo se ve la sombra. Los seis de los protagonistas caben en la Ruta 1.
  - Sin comprobar: con la C-Gear encendida, y donde hay dos suelos en la misma casilla.
- **Lo demás no está hecho** y se declara en `NOT_YET` (`index.ts`): así la app dice por qué falta. Al hacer una capacidad, quítala de ahí.

## Pruebas con el juego

`src/testing.ts` tiene las ayudas de `tools/` con los nombres de las de `pokemon-gen4`; las que faltan se declaran con su motivo, y `tools/engines.ts` no compila si falta alguna.

No hace falta tener partida: `tools/headless/plan-blanco-negro.json` la fabrica desde un cartucho vacío (`docs/herramientas.md`, «Partidas para las pruebas»). Queda en la Ruta 1, con Tepig, la Pokédex, Poké Balls y la hierba al norte.

`iconTest` es el equipo inventado con el que `tools/sprites` compara los iconos; el menú de equipo se abre tocando la pantalla. `tools/battle` y `tools/duo-battle` no valen para este motor. `friendsTest` es lo que `tools/overworld` necesita: el amigo aparece junto al cartel de la Ruta 1.

Comprobado en `IRAS` e `IRBS`: `sprites` (24 iconos, píxel a píxel), `headless` (Ruta 1, Pueblo Arcilla, dentro del laboratorio, de vuelta y tras reiniciar), `states`, y una sala de Blanco con Negro. En `IRAS`, además, una sala con SoulSilver y la hora fija de la consola.
