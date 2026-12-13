# @ss-link/feature-friend-panel

Funcionalidad "Panel de amigos" (capa `feature`: depende de `core` y `family-pokemon`). Nunca escribe en la memoria del juego; desde él se hace también la **historia en pareja** (ADR 0030 y 0031), que pide al motor, por `STORY`, que la partida alcance a la de la pareja.

- `src/logic` (`./logic`, corre en el motor): `friendPanelLogic`, con `requiresPorts: [UI_BRIDGE, NETWORK]` y `requires: []` (muestra motivos en vez de desactivarse).
  - Cada 10 fotogramas lee `POSITION` y `PARTY`. Si han cambiado, los manda a todos por su canal de la sala, y a quien entra (o carga un juego compatible) le manda el estado actual.
  - Por la sala viaja `FriendState` (`state.ts`, versión `v: 1`): `WirePosition | null` y `WirePartyMon[] | null`, el formato común de la familia (ADR 0015), con el detalle de la tarjeta de cada Pokémon (ADR 0021). Lo que llega se valida entero con `parseFriendState`; si algo no cuadra, se descarta entero, salvo el detalle de un Pokémon, que se descarta solo él.
  - Solo trabaja con un jugador si su anuncio incluye `friend-panel`, es de la familia Pokémon y tiene su mismo `familyWire` (ADR 0013). Si no, muestra el motivo.
  - La posición del otro solo se muestra si estáis en el mismo mundo (`sameWorld`, ADR 0006).
- **La pareja** (`src/logic/duo/`, ADR 0030 y 0031): dos jugadores se emparejan para una partida y lo que vence uno contra un jefe llega a la del otro.
  - `duo.ts` (`Duo`): pedir, contestar, deshacer y compartir. Cada 30 fotogramas mira `STORY` y llama a `catchUp` con lo que ha vencido la pareja; el motor decide cuándo es seguro escribir. Sin `STORY` (otro juego) no manda nada.
  - `wire.ts`: sus mensajes, por su propio canal **`friend-panel.duo`** (una app anterior no los ve en el del panel). Viaja el estado (partida, pareja, jefes vencidos), no avisos. Solo se comparte si la pareja es mutua; si su estado no te nombra (pasados 10 s de emparejarse), la ha deshecho.
  - La pareja se guarda por partida en `STORAGE` (`duo/<historia>-<ID>-<nombre en hex>.json`), con lo último que se sabe de lo que ha vencido. `STORAGE` no es obligatorio: sin él dura la sesión.
- `src/ui` (`./ui`, corre en la ventana): `FriendPanel`, React. El equipo de cada amigo va en `PartyList` (`@ss-link/family-pokemon/ui`): con su `details`, sale la misma tarjeta que en tu panel; sin él (un huevo, o un amigo con una versión anterior de la app), no hay tarjeta. Todo el texto (nombres, juegos, motes) va como texto, nunca como HTML.
- `src/messages.ts`: el contrato entre ambas partes. `FriendPanelMsg` (la lista de amigos, de la lógica a la interfaz, con `duo` en cada amigo que puede emparejarse y `duo` del panel solo si hay una pregunta o una pareja) y `FriendPanelRequest` (`ready`: la interfaz, al montarse, pide el estado actual, porque el primer mensaje de la lógica sale antes de que la ventana monte el panel; `duo-ask`, `duo-cancel`, `duo-answer` y `duo-end`).
- La interfaz pregunta con un diálogo (`.modal`, como la ventana Controles): la petición de otro y confirmar antes de deshacer. Con él abierto, las teclas que se pulsan no llegan al juego (se paran al pulsar, no al soltar, para que no se quede ninguna pegada).
