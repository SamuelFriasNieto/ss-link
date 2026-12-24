# @ss-link/feature-item-panel

Funcionalidad "Objetos" (capa `feature`: depende de `core` y `family-pokemon`). Qué objetos se pueden conseguir en el mapa donde está el jugador, como el panel «Item Search» de LinkCable (#231). Solo lee y no viaja por la sala.

- `src/logic` (`./logic`, corre en el motor): `itemPanelLogic`. Cada 30 fotogramas lee `MAP_ITEMS.here()` (ADR 0067) y manda los objetos con el nombre del sitio (`GAME_TEXT.place`, pedido una vez por mapa) y la casilla del jugador (`POSITION`). Sin mapa en marcha, o mientras se leen los de un mapa nuevo, sigue mandando los últimos; si son de otro mapa, con `at` null, para no medir entre mapas, y como mucho `STALE_REFRESHES` veces (unos 2 segundos a 1×): si los nuevos no llegan, el motivo. Sin ninguno aún, también el motivo. Exige `MAP_ITEMS`. Contesta los nombres del juego (`serveNames`, ADR 0042). Nunca DOM ni React.
- `src/ui` (`./ui`, corre en la ventana): `ItemPanel`. Título «Objetos · sitio» y un grupo por clase con cuántos quedan: primero los pendientes, del más cercano al más lejano, con la flecha y los pasos (en línea recta por casillas: no sabe de paredes), y detrás los cogidos, tachados. Un regalo sin casilla dice «regalo». Una clase que no conozca sale en «Otros». Las MT y MO llevan su movimiento (`machineMove` de la familia).
- **Los ocultos salen como «???»** hasta que se cogen, salvo con «Nombrar ocultos», que es de la ventana (`localStorage`, `sslink.nameHidden`) y de fábrica está apagado.
- `src/messages.ts`: `ItemsMsg` y `ItemPanelMessage`, el contrato entre ambas partes. Ojo: `NamesMsg` también tiene un campo `items`; los objetos se distinguen por `place`. Solo local.
- Los estilos (`.item-group`, `.map-item`, `.item-name-hidden`) están en `apps/desktop/src/renderer/style.css`.
