# @ss-link/feature-encounter-panel

Funcionalidad "Rival en combate" (capa `feature`: depende de `core` y `family-pokemon`).

- `src/logic` (`./logic`, corre en el motor): `encounterPanelLogic`. Cada 6 fotogramas lee `BATTLE` (ADR 0024) y envía los rivales o el motivo. Sin `BATTLE` manda el motivo, no se desactiva. Nunca DOM ni React.
- `src/ui` (`./ui`, corre en la ventana): `EncounterPanel`. Fuera de combate no enseña nada; en combate, el nombre, el nivel y el `MonSummary` de cada rival (`layout="inline"`: las gráficas debajo de la tabla, para que quepa en la columna), con la elección estrella/barras común (`useChartKind`).
- `src/messages.ts`: `EncounterMsg` y `EncounterPanelMessage` (con los nombres), el contrato entre ambas partes. Solo local: no viaja por la sala.
- Los nombres del juego (ADR 0042): la lógica los manda al activarse y contesta `{ t: 'names' }` con `serveNames` sobre `GAME_TEXT`; la interfaz los pide con `useGameNames` y los pasa a `MonSummary`.
- Fase 1: solo salvajes (lo decide el motor). Los entrenadores, con su casilla, llegarán en la fase 2.
