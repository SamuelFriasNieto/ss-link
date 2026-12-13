# @ss-link/family-pokemon

Familia Pokémon (capa `family`, solo depende de `@ss-link/core`; React solo en `src/ui/`, ADR 0022). Lo común a los juegos de Pokémon que pueden hablar entre sí.

- **Contratos** (cambiarlos necesita ADR y revisión): `capabilities.ts` (`PARTY`, `POSITION` con su `world`, `BATTLE`: los rivales que hay en el campo, sin respaldo de familia, lo ofrece cada motor, ADR 0024; `OVERWORLD`: cómo se te ve en el mapa y qué amigos enseñar en él, también de cada motor, ADR 0028; `STORY`: de quién es la partida, qué jefes ha vencido y alcanzar a otra que va por delante, también de cada motor, ADR 0030) y `wire/` (formato de red, ADR 0006 y 0015): `WirePartyMon` (resumen del equipo, con el `details` opcional de la tarjeta, ADR 0021; si el detalle no cuadra se descarta solo él), `WirePosition`, `WireActor` (cómo se ve a un jugador en el mapa, ADR 0029), `WireRun` (de quién es una partida), las claves de jefe (`parseStoryKeys`, ADR 0031) y los números de los entrenadores corrientes (`parseTrainerNumbers`, ADR 0033), `WirePokemon` (PK4 completo, para intercambios) y sus analizadores (`parseWirePartyMon`, `parseWirePosition`, `parseWireActor`, `parseWireRun`, `parseStoryKeys`). Lo que llega de otro jugador se valida siempre con ellos.
- **Gen 4** (`gen4/`): PK4 cifrado y orden de bloques (`PartyMon` con estadísticas, IVs, EVs, naturaleza, forma, huevo y habilidad; ADR 0020 y 0024), texto de Gen 4 (tabla de PKHeX en `data/text4-int.json`), estructura del equipo, búsqueda del equipo en memoria.
- `baseStats(species, form)` (`gen4/base-stats.ts`): stats base de Gen 4, con formas. Datos en `data/base-stats-gen4.json`, generados con `scripts/gen-base-stats.mjs` desde PKHeX (no PokeAPI: tiene las stats actuales, no las de Gen 4).
- `natureInfo`: nombre en español de la naturaleza y qué estadística sube y baja (`null` si es neutra).
- `abilityName`: nombre en español de la habilidad (`data/abilities-es.json`, generado con `scripts/gen-abilities.mjs`).
- `speciesName`: nombres en español (`data/species-es.json`, generado desde PokeAPI).
- `pokemonFamily`: respaldo genérico de `PARTY` buscando en memoria (ADR 0009). Los motores que saben dónde está el equipo lo anulan. Declara `wireVersion: WIRE_PROTOCOL` (va en el anuncio de juego, ADR 0013).
- Los datos se **importan** (JSON), nunca se leen con `fs`: este paquete debe funcionar igual en la web.
- **Interfaz** (`src/ui/`, `@ss-link/family-pokemon/ui`, ADR 0022), común a las funcionalidades de la familia:
  - `PartyList`: un equipo como lista; al pasar el ratón (o llegar con el teclado) por un Pokémon con tarjeta, sale `MonSummary`. Ratón y foco guardan su hueco por separado.
  - `MonSummary` recibe un `MonCard` (especie + detalle): naturaleza (rojo sube, azul baja, o "neutra"), tabla con stats base, valor, IV y EV con su total, y los IVs y EVs como dos `StatStar` o como `StatBars`, con escala absoluta (252 EVs, 31 IVs). Si el `MonCard` trae la habilidad (`ability`, solo local, no viaja por la red), muestra su nombre. Con `layout="inline"` (tarjeta abierta en un panel de la columna lateral, que es estrecha) las gráficas van debajo de la tabla en vez de a su lado.
  - Estrellas o barras (`useChartKind`): una sola elección para todas las listas, en `localStorage` (`status-panel.chart`, la clave de siempre); sin almacenamiento, estrellas.
  - Sin `style={…}` (la CSP de la ventana lo bloquea). Las clases están en `apps/desktop/src/renderer/style.css`.
- `@ss-link/family-pokemon/testing`: `partyMon(...)` para los tests de quien use la familia. No es parte de la API de la app.
