# Chat de la sala

Fecha: 2026-12-12 · Decisión: ADR 0019

## Objetivo

Un chat al uso para los jugadores de una sala:

- cada mensaje lleva la hora y el minuto (HH:MM), quién lo ha escrito y el texto, que puede llevar emoticonos;
- un selector de emoticonos pequeño;
- avisos de quién entra y quién sale.

Fuera de alcance por ahora: adjuntar imágenes y el historial anterior a entrar.

## Arquitectura

- El chat es de la app, como la sala (ADR 0013): vive en la ventana, existe sin juego y sobrevive a los cambios de ROM.
- No cambian el protocolo de sala, el servidor ni los puertos del núcleo.
- Piezas en `apps/desktop/src/renderer/`:
  - `room-chat.ts`, lógica pura:
    - `cleanChatText` y `parseChatMsg` validan el texto;
    - `RoomChat` escucha el `RoomClient` (estado, jugadores y mensajes) y guarda las líneas.
  - `Chat.tsx`: `ChatPanel`, la interfaz React.
  - `emojis.ts`: la lista del selector.
  - `room-link.ts`: los canales `app.*` ni llegan al motor ni salen de él (`isAppChannel`).

## Mensaje

Viaja por el canal `app.chat`, a todos (`'*'`), como `{ v: 1, text }`. `text`:

- tiene de 1 a 500 caracteres (puntos de código);
- no lleva espacios en los extremos;
- no lleva caracteres ocultos (`\p{Cc}`, `\p{Cf}`, U+2028 y U+2029), salvo la unión de anchura cero (U+200D) entre dos emojis.

Lo que llega se valida igual. Si algo no cuadra, se descarta entero.

## Comportamiento

- **Autor:** el nombre se busca por el `from` del servidor en la lista de jugadores. Lo de quien no está en la sala se descarta. Los mensajes propios salen como «Tú».
- **Nombres repetidos:** si un nombre coincide con el de otro jugador (sin mirar mayúsculas, tildes ni espacios en los extremos) o con «Tú», lleva los 4 primeros caracteres de su id: «Ana #3fa2».
- **Ritmo:** como mucho 5 mensajes cada 3 s. El siguiente no se envía y se avisa «Vas muy rápido», conservando el borrador.
- **Hora:** la local al recibir el mensaje o al enviarlo.
- **Estados:**
  - `off`: fuera de la sala, o entrando en una sala nueva. No se muestra nada.
  - `paused`: reconectando a la misma sala. Se ven los mensajes, pero no se envía.
  - `live`: dentro de la sala.
- **Al salir de la sala, ser rechazado o cambiar de sala**, el chat se vacía. Se guardan como mucho 200 líneas.
- **Avisos** de entrada y salida, con el nombre que tenía cada uno. La primera lista después de entrar o reconectar no se anuncia.
- **Envío fallido:** si la sala no lo acepta (sin conexión o mensaje demasiado grande), el mensaje propio queda marcado «(no enviado)».

## Interfaz

- Una sección «Chat» en el panel lateral, debajo de la sala.
- Lista con desplazamiento que baja sola si ya estabas abajo.
- Campo «Mensaje»: Intro envía, y el campo se vacía solo si el mensaje se ha podido apuntar. El borrador se recorta a 500 caracteres sin partir emojis (`fitChatText`), y a partir de 450 aparece un contador.
- Botón 🙂: abre una cuadrícula de 40 emoticonos, que inserta en la posición del cursor. Se cierra al elegir uno o con Esc.
- Todo el texto de otros jugadores va como texto, nunca como HTML.
- Mientras se escribe, las teclas no llegan al emulador (`input.ts` ya ignora los campos de texto).

## Pruebas

- `test/renderer/room-chat.test.ts`: la validación (incluidos los emojis compuestos), los estados, los avisos, el autor, el tope de líneas y el envío fallido.
- `test/renderer/chat-panel.test.tsx`: la interfaz (hora, nombre, texto literal, envío, selector y reconexión).
- `test/renderer/room-link.test.ts`: el aislamiento de `app.*`.
- `test/plugins.test.ts`: ninguna funcionalidad usa `app.*`.
- `test/renderer/app.test.tsx`: de punta a punta con un WebSocket de mentira, sin juego cargado.
- A mano: dos instancias (`--data-dir`) contra el servidor local.
