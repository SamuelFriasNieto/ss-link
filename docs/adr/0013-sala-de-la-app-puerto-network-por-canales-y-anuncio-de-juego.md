# 0013. Sala de la app, puerto NETWORK por canales y anuncio de juego

- Estado: Propuesto
- Fecha: 2026-12-10

## Contexto

El puerto `NETWORK` de la arquitectura (`join`, `leave`, `send`, `on`) suponía que una funcionalidad entraba en una sala. En la fase 2 (diseño `docs/superpowers/specs/2026-12-10-red-y-salas-design.md`), la sala tiene que existir sin juego cargado y sobrevivir a los cambios de ROM. Pero cada ROM arranca un proceso de motor nuevo (ADR 0005), y ahí viven las funcionalidades.

Además, el `PeerHello` del ADR 0006 tenía dos campos sin significado definido: un `protocol` ambiguo y un `capabilities`. Y el núcleo no puede saber la versión del formato de red de una familia.

## Decisión

- **La sala es de la app, no del juego.**
  - En escritorio, la conexión con el servidor de salas la lleva la ventana: sobrevive a los cambios de ROM, está aislada y sin Node, y es la forma de la futura versión web.
  - La ventana pasa al motor quién hay en la sala y los mensajes que llegan, por el mismo `MessagePort` que ya comparten.
  - Los datos de otros jugadores nunca pasan por el proceso principal.
- **El puerto `NETWORK` ya no entra ni sale de salas.**
  - Una funcionalidad ve quién hay en la sala: `peers()`, sin uno mismo y vacío fuera de una sala, y `onPeers`, que avisa cuando alguien entra, sale o cambia de juego.
  - Habla con la misma funcionalidad de los demás por su canal propio, `channel(featureId)`, con `send(to | '*', msg)` y `on`, igual que `UiBridge`.
  - `send` nunca llega a uno mismo. Fuera de una sala, a un id que ya no está o por encima del tamaño máximo del servidor, el mensaje se descarta sin error.
- **Lo que llega por un canal es `unknown`.** Cada funcionalidad lo valida con un analizador estricto. Nada que venga de la red decide archivos, rutas, ROMs ni código.
- **`RoomPeer`** es otro jugador de la sala: `id` (lo asigna el servidor a cada conexión), `name`, `appVersion` y `game` (su anuncio, o null si no tiene juego cargado).
- **La lista de jugadores tampoco es de fiar:** la escribe el cliente de cada jugador.
  - El núcleo ofrece `parseRoomPeer`, `parsePeerHello`, `cleanName` e `isRoomId`, con límites de tipos y longitudes (`ROOM_LIMITS`). Es la única regla: el servidor y los clientes validan igual.
  - Quien implementa `NETWORK` solo entrega jugadores que han pasado `parseRoomPeer`. En escritorio se validan en la ventana y otra vez en el adaptador del motor, que no se fía de la ventana.
  - `name` y `label` se muestran siempre como texto. Ni ellos ni los ids (de jugador, versión de la app, sistema, familia, motor, versión del juego, funcionalidad o canal) admiten caracteres de control ni invisibles (anchura cero, dirección del texto).
- **`PeerHello` (anuncio de juego):**
  - `systemId`, `familyId`, `engineId` y `versionId`;
  - `label`, lo que se muestra;
  - `familyWire`, la versión del formato común de red de su familia;
  - `features`, los ids de las funcionalidades activas.

  Lo construye `peerHello()` del núcleo. No lo llama `startSession`: lo llama quien aloja la sesión (en escritorio, el anfitrión del motor) al arrancarla, y lo manda a la sala. La familia es la del motor que reconoció la ROM o, sin motor, la primera que se aplica a ella. La etiqueta se recorta a los límites de la sala; los ids de sistemas, motores, versiones y funcionalidades registrados deben caber en `ROOM_LIMITS`, y lo comprueba un test de cada app.
- **`FamilyPlugin.wireVersion`** (opcional) declara la versión del formato común de red de la familia. La familia Pokémon pone su `WIRE_PROTOCOL`.
- **Compatibilidad por funcionalidad:** una funcionalidad trabaja con un jugador solo si se cumplen tres condiciones. Si no, muestra el motivo.
  - su anuncio incluye la funcionalidad;
  - tiene la misma familia, que no puede ser nula;
  - tiene un `familyWire` no nulo que la funcionalidad entiende.

  Los mensajes de cada funcionalidad llevan su propio número de versión.

## Alternativas consideradas

- **Que cada funcionalidad entre en la sala (el puerto anterior):** la sala moriría con el motor en cada cambio de ROM, y no existiría sin juego.
- **Conexión en el proceso principal:** sobrevive a todo, pero los datos de otros jugadores pasarían por el proceso con más permisos. También harían falta dos retransmisiones nuevas.
- **Un proceso de red aparte:** otro proceso que supervisar, sin ventaja sobre la ventana, que ya está aislada.
- **Versiones por funcionalidad en el anuncio (`friend-panel@1`), sin `familyWire`:** no dice si dos jugadores entienden el mismo formato de familia, que comparten varias funcionalidades.

## Consecuencias

- Las funcionalidades de red tienen su lógica en el motor, que tiene Node: validar lo que llega es obligatorio. A cambio, las fases que escriban en la memoria con datos del otro jugador ya tienen dónde hacerlo.
- Una funcionalidad de red solo existe con un juego cargado. La lista de la sala la muestra la app.
- `PeerHello`, `RoomPeer` y `ROOM_LIMITS` forman parte del protocolo de sala. Cambiarlos es cambiar ese protocolo, que tiene su propio ADR (el del transporte y el servidor de salas).
- Este ADR precisa el ADR 0005 (la ventana lleva la conexión de red) y el 0006 (forma del anuncio y la parte que quedaba pendiente).
- Queda en `Propuesto` hasta que el usuario lo confirme: el diseño aprobado lo incluye, pero el cambio aún no se ha integrado.
