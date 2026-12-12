# @ss-link/feature-status-panel

Funcionalidad "Panel de estado" (capa `feature`: depende de `core` y `family-pokemon`).

- `src/logic` (`./logic`, corre en el motor): cada 6 fotogramas lee `POSITION` y `PARTY` y envía `StatusMsg` por su canal; si algo no está disponible, envía el motivo. Nunca DOM ni React.
- `src/ui` (`./ui`, corre en la ventana): `StatusPanel`, React. Todo el texto va como texto (los motes no se interpretan como HTML).
  - Al pasar el ratón por un Pokémon (o llegar con el teclado) sale `MonSummary`: naturaleza (rojo sube, azul baja, o "neutra"), estadísticas, IVs, EVs y `EvStar`, la estrella de EVs con escala absoluta (252 = extremo). Los huevos no la enseñan.
  - Sin `style={…}`: la CSP de la ventana lo bloquea. Las clases están en `apps/desktop/src/renderer/style.css`.
- `src/messages.ts`: el contrato entre ambas partes.
