# @ss-link/adapter-network-websocket

La sala por WebSocket (capa `adapter`, ADR 0013 y 0014). Solo usa APIs estándar. El cliente corre en la ventana de Electron (o en un navegador) y el proxy en el proceso del motor; nada de esto corre en el proceso principal.

- `protocol.ts`: el protocolo de sala, que comparte con el servidor (`apps/rooms-server`). Tipos de los mensajes, analizadores estrictos (`parseClientMsg`, `parseServerMsg`), códigos de sala (`newRoomCode`, `isRoomCode`, `normalizeRoomCode`), `roomUrl` y `versionVerdict`. **Cambiarlo es cambiar el protocolo**: sube `ROOM_PROTOCOL`, con ADR y revisión.
- `client.ts`: `RoomClient`. Entra y sale de la sala, mantiene la lista de jugadores (ya validados), anuncia el juego, envía y recibe por canales, y se reconecta sola con espera creciente (de 1 s a 30 s). Comprueba que la conexión sigue viva con un ping cada 25 s, y la da por perdida si no recibe la bienvenida en 15 s. Un rechazo del servidor no se reintenta.
- `bridge.ts`: `createNetworkProxy`, el puerto `NETWORK` en el motor sobre el canal con la ventana (`RoomToEngine` de la ventana al motor, `NetSend` del motor a la ventana). No se fía de la ventana: vuelve a validar la lista de jugadores y descarta mensajes de quien no está en la sala. Un mensaje que no se puede copiar a la ventana (funciones, símbolos) se descarta sin error.
- Lo que llega del servidor se valida siempre; lo que no cuadra se descarta sin tumbar nada. Un mensaje que no se puede pasar a JSON no se envía.
