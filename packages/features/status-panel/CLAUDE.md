# @ss-link/feature-status-panel

Funcionalidad «Tu equipo» (capa `feature`: depende de `core` y `family-pokemon`). Su id sigue siendo `status-panel`, el de cuando se llamaba «Panel de estado».

- `src/logic` (`./logic`, corre en el motor): cada 6 fotogramas lee `PARTY` y envía `StatusMsg` por su canal; si no está disponible, envía el motivo. En combate, si `BATTLE` (opcional) da tu bando (`player`, ADR 0024), envía ese equipo en su lugar, con los huecos en el campo en `active`: en Gen 4 el combate lucha con su copia del equipo y solo la vuelca a la partida al acabar (#127). Una lectura suelta sin combate (un Pokémon del rival a medio descifrar) no lo devuelve a `PARTY`: solo 3 seguidas (`BATTLE_MISSES`). Lo que ven los amigos (`friend-panel`) sigue saliendo de `PARTY`. Contesta también a los sprites que pide la interfaz (`serveSprites`, ADR 0035). No lee `POSITION`: el jugador no necesita el número de mapa ni las coordenadas. Nunca DOM ni React.
- `src/ui` (`./ui`, corre en la ventana): `StatusPanel`, React. Todo el texto va como texto (los motes no se interpretan como HTML).
  - El equipo va en `PartyList` (`@ss-link/family-pokemon/ui`): el sprite de cada Pokémon, y su tarjeta al pasar el ratón; los huevos no la enseñan.
- `src/messages.ts`: el contrato entre ambas partes (`StatusPanelMessage`, en los dos sentidos).
- Los nombres del juego (movimientos, habilidades, objetos; ADR 0042): la lógica los manda al activarse y contesta `{ t: 'names' }` con `serveNames` sobre `GAME_TEXT`; la interfaz los usa por `PartyList`.
