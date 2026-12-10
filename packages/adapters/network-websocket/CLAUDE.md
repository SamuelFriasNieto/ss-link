# @ss-link/adapter-network-websocket

Cliente del servidor de salas (capa `adapter`, ADR 0014). Solo usa el `WebSocket` estándar: corre en la ventana de Electron y en un navegador, nunca en el proceso principal.

- `protocol.ts`: el protocolo de sala, que comparte con el servidor (`apps/rooms-server`). Tipos de los mensajes, analizadores estrictos (`parseClientMsg`, `parseServerMsg`), códigos de sala (`newRoomCode`, `isRoomCode`, `normalizeRoomCode`), `roomUrl` y `versionVerdict`. **Cambiarlo es cambiar el protocolo**: sube `ROOM_PROTOCOL`, con ADR y revisión.
- `client.ts`: `RoomClient`. Entra y sale de la sala, mantiene la lista de jugadores (ya validados), anuncia el juego, envía y recibe por canales, y se reconecta sola con espera creciente (de 1 s a 30 s). Comprueba que la conexión sigue viva con un ping cada 25 s, y la da por perdida si no recibe la bienvenida en 15 s. Un rechazo del servidor no se reintenta.
- Lo que llega del servidor se valida siempre; lo que no cuadra se descarta sin tumbar nada.
