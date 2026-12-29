# 0014. Servidor de salas con WebSocket en Cloudflare y protocolo de sala

- Fecha: 2026-12-11

## Contexto

El ADR 0006 dejó el transporte de las salas para su propio ADR. En la fase 2, dos amigos tienen que entrar en una sala con un código y verse, cada uno con su app de escritorio y detrás de su propio router. El servidor lo mantiene el usuario y no debe costar dinero. Lo más sencillo es un servidor central que retransmita todo.

## Decisión

- **Transporte: WebSocket con un servidor que retransmite** (elección del usuario). El cliente (`@ss-link/adapter-network-websocket`) solo usa el `WebSocket` estándar, así que sirve igual en la futura versión web.
- **Dónde corre: Cloudflare Workers + Durable Objects, plan gratuito** (elección del usuario; lo mantiene y lo publica el usuario).
  - Una sala es un Durable Object, `idFromName(código)`, con la API de hibernación de WebSocket.
  - Cada jugador vive en el attachment de su socket. Cuando sale el último, no queda nada guardado. Mientras hay alguien, el censo de las estadísticas guarda aparte cuánta gente tiene (ADR 0079).
  - Los `ping` se responden con la respuesta automática, sin despertar al objeto.
- **Forma del código** (`apps/rooms-server`):
  - la lógica de la sala es código puro (`RoomLogic`);
  - encima hay dos capas finas: el Worker y un servidor Node sobre `ws`, para tests y desarrollo;
  - `wrangler` no se instala: se ejecuta con `pnpm dlx` al publicar.
- **El servidor es un retransmisor.** Conoce el sobre del protocolo, nunca lo que dicen las funcionalidades.
- **Protocolo de sala, versión 1:** JSON sobre `wss://<servidor>/rooms/<CÓDIGO>?v=<versión>`.
  - **App → servidor:** `join {name, appVersion}` (siempre el primero), `game {hello | null}`, `send {to: id | '*', ch, msg}` y `ping`.
  - **Servidor → app:** `welcome {you, peers}`, `refused {reason}`, `peer-joined {peer}`, `peer-updated {peer}`, `peer-left {id}`, `msg {from, ch, msg}` y `pong`.
  - **Validación:** los dos lados validan cada mensaje con analizadores estrictos y se quedan solo con los campos conocidos. Usan las mismas reglas del núcleo (ADR 0013): `parseRoomPeer` y `parsePeerHello` para jugadores y anuncios, `cleanName` para los nombres e `isRoomId` para todos los ids (sin caracteres ocultos). Si el servidor no puede guardar a un jugador de forma que se lea igual, lo rechaza en vez de dejarlo a medias.
  - **Ids:** cada conexión recibe un id nuevo que asigna el servidor.
- **Versiones:**
  - El servidor acepta el rango `MIN_ROOM_PROTOCOL`–`ROOM_PROTOCOL`. Si la app queda fuera, la rechaza con `client-too-old` o `server-too-old`.
  - Dentro de la sala, cada funcionalidad decide con el anuncio de juego (ADR 0013).
  - `ROOM_LIMITS` del núcleo forma parte del protocolo.
  - Cambiar el protocolo es subir `ROOM_PROTOCOL`: se publica primero el servidor y después la app.
- **Códigos de sala:**
  - 6 caracteres de un alfabeto de 31 sin ambiguos (sin O, 0, I, 1 ni L), generados en la app sin sesgo.
  - La sala existe mientras haya alguien dentro, así que el código es reutilizable.
  - Solo hay salas privadas: entra quien tiene el código.
- **Límites:**
  - 8 jugadores por sala;
  - 16 KiB por mensaje (`ROOM_LIMITS.messageBytes`);
  - 40 mensajes por segundo y conexión, sin contar el `ping` (el resto se descarta);
  - nombres de 1 a 24 caracteres sin caracteres ocultos.
- **Rechazos:**
  - antes de presentarse solo vale un `join` correcto; lo demás se rechaza con motivo (`bad-name`, `bad-message`, `bad-code`, `room-full`) y se cierra;
  - una conexión rechazada queda marcada (en Cloudflare, en su attachment), así que lo que mande mientras se cierra se ignora: nunca llega a entrar. En Cloudflare se marca igual toda conexión que se cierra;
  - las rechazadas no ocupan sitio;
  - después de presentarse, lo que no cuadra se descarta sin echar a nadie, y un anuncio que no cabe en el attachment se ignora.
- **El cliente:**
  - se reconecta solo, esperando de 1 s a 30 s;
  - hace ping cada 25 s y da la conexión por perdida sin respuesta en 10 s, o si no recibe la bienvenida en 15 s;
  - no reintenta tras un rechazo.

## Alternativas consideradas

- **Conexión directa con WebRTC:** también necesita un servidor para que los jugadores se encuentren, falla con CGNAT si no hay TURN, y el proceso del motor no tiene WebRTC. Puede llegar más adelante como otro adaptador del mismo puerto.
- **Render gratuito:** se duerme tras 15 minutos sin tráfico y tarda en torno a un minuto en despertar.
- **El servidor en el PC de un jugador:** hay que abrir puertos o montar un túnel, no funciona con CGNAT y solo hay sala con ese PC encendido.
- **Códigos elegidos por el jugador:** se adivinan y chocan entre grupos.
- **Exigir la misma versión de la app:** cualquier actualización que no toca la red separaría a los jugadores.

## Consecuencias

- Hay un servicio en la cuenta de Cloudflare del usuario: publicarlo y mantenerlo es suyo.
- Una sala no guarda nada y no hay cuentas. Quien tenga el código entra.
- El protocolo tiene su propio número de versión.
- Nueva dependencia del servidor: `ws` (pequeña, sin dependencias), solo para el servidor Node de pruebas y desarrollo.
