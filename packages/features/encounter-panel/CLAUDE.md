# @ss-link/feature-encounter-panel

Funcionalidad "Rival en combate" (capa `feature`: depende de `core` y `family-pokemon`).

- `src/logic` (`./logic`, corre en el motor): `encounterPanelLogic`. Cada 6 fotogramas lee `BATTLE` (ADR 0024) y envía los bandos rivales, o el motivo. Exige `BATTLE`: sin ella no se activa y la columna de la app dice el motivo. Nunca DOM ni React.
  - **Lo desvelado** (`seen.ts`, `Seen`): a cada bando le añade `seen`, los huecos de su equipo que han estado en el campo en este combate. En un salvaje, todos.
  - **Cuándo empieza de cero:** con otros rivales (otros PID o especies), o tras tres lecturas seguidas sin combate. Una lectura suelta sin combate puede ser una lectura a medias, y no lo borra.
- `src/ui` (`./ui`, corre en la ventana): `EncounterPanel` y `EncounterSettingsTab`.
  - **Los ajustes** (`settings.ts`, `useEncounterSettings`): qué se ve de salvajes y de entrenadores, con «Verlos», lo oculto (`hidden: MonField[]`, se guarda lo oculto, no lo visible) y, en entrenadores, `hideUnseen`. Son del panel, no de la app: los guarda la ventana en `localStorage` (`sslink.encounter`), los valida dato a dato al leerlos, y el panel y la pestaña los comparten al momento. De fábrica, los salvajes con todo y los entrenadores sin ver, con «Ocultar» marcada.
  - `EncounterSettingsTab`: su pestaña, que la app pone en Ajustes → Juego (`IN_SETTINGS`). Lleva también la casilla de los puntos de esfuerzo (`useEvYields` de la familia), fuera de los grupos porque vale para salvajes, entrenadores y el panel de salvajes.
  - Va en la tira bajo el juego (`StripSlot` de la familia), y en combate se queda con ella entera (`shows: 'all'`). En la tira, el salvaje con su nivel y sus PS, o el entrenador con los iconos de su equipo, sin lo oculto; lo que sigue va en la tarjeta («Ficha»).
  - Fuera de combate, o en un tipo de combate sin «Verlos», no enseña nada.
  - Contra salvajes: el nombre, el nivel y los PS, y el `MonSummary` de cada uno (`layout="inline"`: las gráficas debajo de la tabla, para que quepa en la tarjeta estrecha), con la elección estrella/barras común (`useChartKind`) y sin lo oculto. Con `useEvYields`, la tarjeta dice los puntos de esfuerzo que da (`evYield`), también la de cada Pokémon de un entrenador.
  - Contra entrenadores: un bloque por bando, con su nombre («Entrenador» si no se ha leído) y una `PartyList` con `hidden`, `active` y, con «Ocultar», `unseen` (los que no están en `seen`). Pide los sprites por su canal y la lógica los sirve (`serveSprites`). No lleva la clase `encounter`: esa deja la tarjeta abierta en su sitio, y en la lista tiene que flotar.
  - **Lo que aprende por nivel** (ADR 0066): el salvaje, en la pestaña «Movimientos» de su tarjeta (`TabbedCard`), con altura máxima; el del entrenador, al fijar su tarjeta con un clic. No sale con «Nivel» o «Movimientos» ocultos (`hidesLearnset`) ni en los «?».
- `src/messages.ts`: `EncounterMsg` (`kind` y los bandos, `EncounterSide`, con su `seen`) y `EncounterPanelMessage` (con los nombres), el contrato entre ambas partes. Solo local: no viaja por la sala.
- Los nombres del juego (ADR 0042): la lógica los manda al activarse y contesta `{ t: 'names' }` con `serveNames` sobre `GAME_TEXT`; la interfaz los pide con `useGameNames` al montarse y los pasa a `MonSummary`.
