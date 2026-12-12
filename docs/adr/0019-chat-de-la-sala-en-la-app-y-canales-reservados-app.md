# 0019. Chat de la sala en la app y canales reservados app.*

- Estado: Propuesto
- Fecha: 2026-12-12

## Contexto

Los jugadores de una sala quieren hablar entre ellos con un chat al uso: la hora y el minuto, quién lo ha escrito y emoticonos. Las imágenes quedan fuera por ahora (diseño `docs/superpowers/specs/2026-12-12-chat-de-sala-design.md`).

La sala es de la app (ADR 0013): existe sin juego cargado y sobrevive a los cambios de ROM. Las funcionalidades, en cambio, viven en el motor y solo existen con un juego. Además, la sala reparte los canales por id de funcionalidad, y el motor puede enviar por cualquier canal.

## Decisión

- **El chat es de la app, no una funcionalidad.**
  - Vive en la ventana, junto a la sala: `RoomChat` (`apps/desktop/src/renderer/room-chat.ts`) y `ChatPanel` (`Chat.tsx`).
  - Usa directamente el `RoomClient`. No cambian el protocolo de sala, el servidor ni los puertos del núcleo.
- **Los canales `app.*` de la sala son de la app.**
  - `room-link.ts` no pasa al motor lo que llega por ellos y descarta lo que el motor quiera enviar por ellos (`isAppChannel`). Así ningún plugin puede leer el chat ni escribir en él.
  - Un test de la app comprueba que ninguna funcionalidad tiene un id `app.*`.
- **El mensaje del chat:**
  - Viaja por `app.chat` como `{ v: 1, text }`. `text` tiene de 1 a 500 caracteres (puntos de código) y no lleva caracteres ocultos: controles, anchura cero, dirección del texto, sustitutos sueltos ni saltos de línea. La única excepción es la unión de anchura cero dentro de un emoji compuesto. Las banderas de subdivisiones (🏴 de Escocia) llegan como bandera negra, porque sus etiquetas son caracteres ocultos.
  - El campo de texto recorta el borrador a 500 caracteres sin partir nunca un emoji (`fitChatText`). Cerca del límite enseña un contador.
  - Lo que llega se valida con `parseChatMsg`, y lo que no cuadra se descarta.
  - Se muestra siempre como texto.
- **El autor lo da el servidor, no el mensaje.** El nombre se busca por el `from` del sobre en la lista de jugadores, y se descarta lo de quien no está en la sala. Así nadie puede hacer pasar un mensaje por de otro jugador concreto.
- **Nombres repetidos:** el servidor no exige nombres únicos. Si un nombre coincide con el de otro jugador de la sala (sin mirar mayúsculas, tildes ni espacios en los extremos), o con «Tú», que es como salen los propios, se muestra con un trozo de su id: «Ana #3fa2». El id lo asigna el servidor y todos lo ven igual.
- **Ritmo de envío:** como mucho 5 mensajes de chat cada 3 s. El siguiente no se envía y se avisa, conservando el borrador. El servidor descarta en silencio lo que pase de 40 mensajes por segundo y conexión, compartidos con las funcionalidades del juego (ADR 0014), y esto deja al chat muy por debajo de ese límite.
- **La hora es la local** al recibir el mensaje, o al enviarlo si es propio. La del otro no es de fiar y su reloj puede ir distinto.
- **No hay historial.**
  - Se ve lo que se dice desde que entras: el servidor sigue sin guardar nada.
  - Se conservan como mucho 200 líneas en memoria. Se mantienen al reconectar a la misma sala y se borran al salir o al cambiar de sala.
- **Avisos de entrada y salida** a partir de la lista de jugadores. La primera lista después de entrar o reconectar no se anuncia.
- **Emoticonos:** un selector propio con una lista fija (`emojis.ts`), sin dependencias. Cualquier emoji Unicode escrito o pegado también vale.

## Alternativas consideradas

- **Una funcionalidad (`packages/features/chat`):** viviría en el motor, así que no habría chat sin ROM cargada y se cortaría en cada cambio de juego.
- **Un mensaje nuevo del protocolo de sala (`chat`):** obliga a subir `ROOM_PROTOCOL` y a publicar primero el servidor. Y no aporta nada: el servidor ya garantiza el autor en `msg {from}`.
- **Historial que pasa otro jugador al entrar:** lo escribe un cliente cualquiera y podría venir manipulado, con mensajes atribuidos a otros.
- **Historial en el servidor:** el servidor dejaría de ser un simple retransmisor (ADR 0014).
- **Un selector de emojis de una librería:** es una dependencia de peso para una lista que cabe en una línea.

## Consecuencias

- Hay chat en cualquier sala, con o sin juego, sin tocar el servidor publicado.
- El prefijo `app.` queda reservado en los ids de canal: una funcionalidad no puede llamarse así.
- Quien entra tarde no ve lo anterior.
- Para adjuntar imágenes habrá que decidir cómo superar los 16 KiB por mensaje de la sala (`ROOM_LIMITS.messageBytes`), en su propio ADR.
- Si llega la versión web, `RoomChat` y `ChatPanel` tendrán que subir a un paquete compartido.
