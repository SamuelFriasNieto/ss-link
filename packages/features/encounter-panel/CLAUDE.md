# @ss-link/feature-encounter-panel

Funcionalidad "Rival en combate" (capa `feature`: depende de `core` y `family-pokemon`).

- `src/logic` (`./logic`, corre en el motor): `encounterPanelLogic`. Cada 6 fotogramas lee `BATTLE` (ADR 0024) y envía los bandos rivales, o el motivo. Sin `BATTLE` manda el motivo, no se desactiva. Nunca DOM ni React.
  - **Lo desvelado** (`seen.ts`, `Seen`): a cada bando le añade `seen`, los huecos de su equipo que han estado en el campo en este combate. En un salvaje, todos.
  - **Cuándo empieza de cero:** con otros rivales (otros PID o especies), o tras tres lecturas seguidas sin combate. Una lectura suelta sin combate puede ser una lectura a medias, y no lo borra.
- `src/ui` (`./ui`, corre en la ventana): `EncounterPanel`.
  - Fuera de combate no enseña nada.
  - Contra salvajes: el nombre, el nivel y el `MonSummary` de cada uno (`layout="inline"`: las gráficas debajo de la tabla, para que quepa en la columna), con la elección estrella/barras común (`useChartKind`).
  - Contra un entrenador, de momento nada: llegará con sus ajustes (#116).
- `src/messages.ts`: `EncounterMsg` (`kind` y los bandos, `EncounterSide`, con su `seen`) y `EncounterPanelMessage` (con los nombres), el contrato entre ambas partes. Solo local: no viaja por la sala.
- Los nombres del juego (ADR 0042): la lógica los manda al activarse y contesta `{ t: 'names' }` con `serveNames` sobre `GAME_TEXT`; la interfaz los pide con `useGameNames` y los pasa a `MonSummary`.
