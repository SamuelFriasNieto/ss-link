# @ss-link/feature-status-panel

Funcionalidad "Panel de estado" (capa `feature`: depende de `core` y `family-pokemon`).

- `src/logic` (`./logic`, corre en el motor): cada 6 fotogramas lee `POSITION` y `PARTY` y envía `StatusMsg` por su canal; si algo no está disponible, envía el motivo. Nunca DOM ni React.
- `src/ui` (`./ui`, corre en la ventana): `StatusPanel`, React. Todo el texto va como texto (los motes no se interpretan como HTML).
  - El equipo va en `PartyList` (`@ss-link/family-pokemon/ui`), con la tarjeta de cada Pokémon al pasar el ratón; los huevos no la enseñan.
- `src/messages.ts`: el contrato entre ambas partes.
