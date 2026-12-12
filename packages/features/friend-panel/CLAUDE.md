# @ss-link/feature-friend-panel

Funcionalidad "Panel de amigos" (capa `feature`: depende de `core` y `family-pokemon`). Fase 2, **solo lectura**: nunca escribe en la memoria del juego.

- `src/logic` (`./logic`, corre en el motor): `friendPanelLogic`, con `requiresPorts: [UI_BRIDGE, NETWORK]` y `requires: []` (muestra motivos en vez de desactivarse).
  - Cada 10 fotogramas lee `POSITION` y `PARTY`. Si han cambiado, los manda a todos por su canal de la sala, y a quien entra (o carga un juego compatible) le manda el estado actual.
  - Por la sala viaja `FriendState` (`state.ts`, versión `v: 1`): `WirePosition | null` y `WirePartyMon[] | null`, el formato común de la familia (ADR 0015), con el detalle de la tarjeta de cada Pokémon (ADR 0021). Lo que llega se valida entero con `parseFriendState`; si algo no cuadra, se descarta entero, salvo el detalle de un Pokémon, que se descarta solo él.
  - Solo trabaja con un jugador si su anuncio incluye `friend-panel`, es de la familia Pokémon y tiene su mismo `familyWire` (ADR 0013). Si no, muestra el motivo.
  - La posición del otro solo se muestra si estáis en el mismo mundo (`sameWorld`, ADR 0006).
- `src/ui` (`./ui`, corre en la ventana): `FriendPanel`, React. El equipo de cada amigo va en `PartyList` (`@ss-link/family-pokemon/ui`): con su `details`, sale la misma tarjeta que en tu panel; sin él (un huevo, o un amigo con una versión anterior de la app), no hay tarjeta. Todo el texto (nombres, juegos, motes) va como texto, nunca como HTML.
- `src/messages.ts`: el contrato entre ambas partes. `FriendPanelMsg` (la lista de amigos, de la lógica a la interfaz) y `FriendPanelRequest` (`ready`: la interfaz, al montarse, pide el estado actual, porque el primer mensaje de la lógica sale antes de que la ventana monte el panel).
