# @ss-link/engine-pokemon-hgss

Motor Pokémon HeartGold/SoulSilver (capa `engine`: depende de `core` y `family-pokemon`).

- **Versiones como datos** (ADR 0008): `versions/*.json` (huella SHA-1, código, idioma, puntero al bloque de partida, desplazamientos, `battlePointer` opcional). Para añadir una versión: un JSON nuevo y una línea en `src/versions/index.ts`. **Nunca** código por versión.
- `identifyHgss`: exacta (huella) → código completo (`code`, "no verificada") → prefijo `IPG`/`IPK` (`prefix`, sin datos).
- `hgssEngine`: ofrece `PARTY` y `POSITION` leyendo `[saveBlockPointer] + saveBlock.party/location`. Cada lectura pasa una comprobación de cordura. Sin versión, encuentra solo el puntero y ofrece las dos igual; si no lo encuentra, el equipo se busca con `scanParty`, de la familia.
- `save-block.ts` (ADR 0018): dónde está el bloque de la partida. Con datos, por su puntero; sin ellos, busca el equipo (también el vacío de una partida nueva) y el primer puntero que señala su bloque. El juego deja una copia atrasada del bloque a la que **no señala ningún puntero**: no te fíes de un equipo encontrado sin comprobarlo.
- `hgssEngine` ofrece también `BATTLE` (`battle.ts`, ADR 0024). El combate es una estructura en memoria dinámica con cuatro punteros a equipos de combate: `+0x68` el jugador, `+0x6C` el rival, `+0x70` y `+0x74` los otros dos de un doble. Con `battlePointer` en los datos se lee directo (fuente `engine`); sin él se busca su forma y se recuerda el puntero (como mucho cada 5 s; fuente `scan`). Si la ROM solo coincide por código (no verificada), sus punteros pueden no valer: se prueba el puntero y, si falla, se busca.
- Nunca vale un PK4 suelto: al huir el juego deja una copia vieja del salvaje. Solo vale la estructura entera con tu equipo en el lado del jugador.
- Fase 1: solo cuando el equipo rival tiene un Pokémon (un salvaje).
- Versiones: `heart-gold-en.json` (con `battlePointer`). SoulSilver ES sin `battlePointer` (por confirmar: probablemente `0x021D1150`).
- Posición dentro del bloque: mapa, entrada, x, y (s32). El mundo es siempre `johto` (ADR 0015): todos los mapas de HG/SS, también Kanto, comparten numeración.
- **El mapa** (`overworld/`, ADR 0028): `OVERWORLD`, los amigos de la sala como personajes del juego. Es la única parte que **escribe en el juego y ejecuta código en él**:
  - `game-code.ts`: las funciones del juego, por su huella. Si una no aparece exactamente una vez, en esa versión no se toca nada.
  - `game-call.ts`: pide al juego que ejecute una función. El código va en Thumb a mano; `src/test/thumb.ts` lo ejecuta en los tests. Nunca se engancha dos veces: se llamaría a sí mismo.
  - `field.ts`: la forma del mapa y de sus personajes. `overworld.ts`: a quién crear, mover o quitar.
  - **Ningún amigo puede acabar en el `.sav`:** con una tarea del mapa en marcha no hay ninguno. Si tocas algo de aquí, pasa `pnpm --filter @ss-link/tools overworld` con una copia de una partida.
- Cómo encontrar direcciones de una versión nueva: README, "Cómo encontrar direcciones" (`tools/`).
