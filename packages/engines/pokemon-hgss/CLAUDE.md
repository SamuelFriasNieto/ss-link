# @ss-link/engine-pokemon-hgss

Motor Pokémon HeartGold/SoulSilver (capa `engine`: depende de `core` y `family-pokemon`).

- **Versiones como datos** (ADR 0008): `versions/*.json` (huella SHA-1, código, idioma, puntero al bloque de partida, desplazamientos). Para añadir una versión: un JSON nuevo y una línea en `src/versions/index.ts`. **Nunca** código por versión.
- `identifyHgss`: exacta (huella) → código completo (`code`, "no verificada") → prefijo `IPG`/`IPK` (`prefix`, sin datos).
- `hgssEngine`: ofrece `PARTY` y `POSITION` leyendo `[saveBlockPointer] + saveBlock.party/location`. Cada lectura pasa una comprobación de cordura. Sin versión, declara ambas no disponibles (el equipo lo busca entonces la familia).
- Posición dentro del bloque: mapa, entrada, x, y (s32). El mundo es siempre `johto` (ADR 0015): todos los mapas de HG/SS, también Kanto, comparten numeración.
- Cómo encontrar direcciones de una versión nueva: README, "Cómo encontrar direcciones" (`tools/`).
