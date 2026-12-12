# Fase 2: red y salas (diseño)

- Fecha: 2026-12-10
- Estado: borrador para aprobar
- Parte de: `main` con el PR #2 integrado

## Intención

ss-link existe para jugar a Pokémon SoulSilver con un amigo por internet, al estilo de LinkCable. La fase 1 lee del juego el mapa, las coordenadas y el equipo. La fase 2 pone la base de red: dos jugadores entran en una **sala con código** y cada uno ve en su panel el mapa, las coordenadas y el equipo del otro.

Es **solo lectura**. Es el primer uso útil de la red, y no arriesga la partida porque no se escribe nada en la memoria del juego. Escribir en la memoria (tope de nivel, repartir experiencia) llegará en una fase posterior, apoyado en lo que se construya aquí.

### Cómo lo hace LinkCable (referencia, linkcable.app/guide)

- Todo pasa por su servidor central, que retransmite cada paso, intercambio y combate.
- Las salas pueden ser públicas o privadas (con enlace o código). Caben hasta 8 jugadores.
- No hay cuentas: cada jugador escribe un nombre. Diamante, Perla, Platino, HeartGold y SoulSilver comparten sala, y en el mapa solo ves a los de tu región.
- Los demás ven tu nombre, tu juego, dónde estás y tu equipo.

## Objetivos

1. Crear una sala, unirse con su código y salir de ella. Ver quién hay en la sala, con su nombre, su juego y un aviso si las versiones de la app no coinciden.
2. La sala no depende del juego: se puede entrar antes de cargar la ROM y se sigue dentro al cambiar de ROM.
3. Un **panel de amigos** que muestra, de cada jugador de la sala:
   - el mapa y las coordenadas, solo si estáis en el mismo mundo (ADR 0006);
   - su equipo, con mote, especie, nivel y PS, igual que el panel de estado propio.

   Se actualiza solo cuando algo cambia.
4. Se ve el estado de la conexión: conectando, en la sala, reconectando o rechazado (con el motivo). Si la conexión se corta, la app se reconecta sola a la misma sala.
5. Un servidor de salas en Cloudflare, más un servidor local en Node para las pruebas y el desarrollo.

### Cómo sabremos que funciona

- Dos instancias de la app (en el mismo PC o en dos), contra el servidor publicado, entran en la misma sala con un código.
- Cada una ve el mapa, las coordenadas y el equipo de la otra, y un cambio aparece en el panel del otro en menos de un segundo.
- Salir y volver a entrar funciona, y cambiar de ROM no saca a nadie de la sala.
- Con el servidor caído, la app funciona exactamente igual que en la fase 1 y la parte de la sala muestra el error.
- Un mensaje mal formado, venga del servidor o de otro jugador, nunca tumba la ventana ni el motor.

## Fuera de alcance

- Escribir en la memoria del juego: tope de nivel, experiencia, intercambios y combates.
- Ver al otro caminando en tu pantalla.
- Chat, salas públicas con lista, cuentas e inicio de sesión.
- Nombres de mapa: se sigue mostrando el número, como en el panel propio.
- Ocultar tu equipo a los demás.
- Tomar el nombre del entrenador como nombre por defecto, porque exigiría buscar antes su dirección en la memoria.
- **El instalador para Windows.** Es un cambio aparte, justo después de este. Hasta entonces la fase 2 se prueba desde el código.

## Lo que sería un fracaso aunque funcione

- Que una prueba o una segunda instancia escriba en la partida real (`%APPDATA%\ss-link\saves\`). Para probar se usa siempre una copia.
- Que lo que llega por la red (del servidor o de otro jugador) pueda tumbar la app, ejecutarse como HTML, pasar por el proceso principal o servir para elegir archivos, rutas o ROMs. Ver «Datos de la red y procesos».
- Que la app sin red, o sin servidor, se comporte distinto que en la fase 1.
- Que el núcleo sepa de WebSocket, de Cloudflare o de Pokémon.
- Que una funcionalidad importe a otra.
- Que el servidor guarde algo de los jugadores más allá de la vida de la sala.

## Restricciones

- **Capas** (ADR 0003): la plataforma solo en `adapters/*`, `apps/*` y `src/desktop/`; React solo en `apps/*` y `src/ui/`. Ni las funcionalidades ni los motores se importan entre sí.
- **Contratos:**
  - cambiar un puerto del núcleo (`NETWORK`) o una capacidad (`POSITION`) exige ADR y revisión;
  - el protocolo de red y el transporte exigen ADR;
  - cada ADR va en el mismo cambio que lo implementa;
  - un paquete nuevo siempre pasa revisión.
- **TDD** en todo: primero el test, verlo fallar, y luego implementar.
- **La puerta del commit** (ADR 0012): nunca `--no-verify`, y tras dos rondas bloqueantes decide el usuario.
- **Electron 45 / Node 24.** El proceso del motor tiene WebSocket cliente pero no WebRTC, y la ventana tiene WebSocket de serie.
- **CSP de la ventana:** hoy es `default-src 'self'`. Hay que abrir `connect-src` solo al origen del servidor de salas (y a `localhost` en desarrollo), sin nada más.
- **Disco C: justo** (unos 4 GB libres). Hay que evitar dependencias pesadas permanentes, como `wrangler` o el pool de pruebas de Workers, y worktrees innecesarios.
- **Los tests nunca usan la red real.** Se prueba contra un servidor local en `localhost` o con dobles de prueba.
- **Publicar el servidor, hacer merge y configurar GitHub lo decide y lo hace el usuario.**

## Enfoques considerados y decisiones

### Transporte (decisión del usuario: servidor de salas con WebSocket)

- **Servidor de salas con WebSocket (elegido).** Un servidor retransmite los mensajes entre los de una misma sala.
  - Funciona detrás de cualquier router, encaja con la futura versión web y el cliente no necesita dependencias nuevas.
  - Es lo que hace LinkCable.
  - La latencia que añade es irrelevante para leer posición y equipo.
- **Conexión directa con WebRTC (descartado).**
  - También necesita un servidor para que los jugadores se encuentren.
  - Falla con CGNAT si no hay un servidor TURN.
  - El motor no tiene WebRTC, así que habría que añadir una librería nativa o pasar por la ventana.
  - Puede llegar más adelante como otro adaptador del mismo puerto, si alguna vez hace falta tiempo real.

### Dónde corre el servidor (decisión del usuario: Cloudflare; lo mantiene el usuario)

- **Cloudflare Workers + Durable Objects, plan gratuito (elegido).**
  - Siempre encendido y sin tocar el router.
  - 100.000 peticiones al día. Con la hibernación de WebSocket, los mensajes entrantes cuentan aparte, y una tarde de juego gasta una fracción mínima.
  - Una sala es un Durable Object cuyo nombre es el código de la sala.
- **Render gratuito (descartado):** se duerme tras 15 minutos sin tráfico y tarda en torno a un minuto en despertar.
- **En el PC de un jugador (descartado):** hay que abrir puertos o montar un túnel, no funciona con CGNAT y solo hay sala con ese PC encendido.

### Qué parte de la app lleva la conexión (decisión del usuario: la ventana)

- **La ventana (elegido).**
  - Sobrevive a los cambios de ROM y ya está aislada (sin Node, con `contextIsolation`): es el mejor sitio para recibir datos de otros jugadores.
  - Ya habla directamente con el motor por un `MessagePort`.
  - Tiene la misma forma que la futura versión web: la página lleva la conexión y el motor va en un worker.
  - En contra: si la ventana se recarga (en desarrollo), sale de la sala y vuelve a entrar sola con el código recordado.
- **El proceso principal (descartado):** los datos de otros jugadores pasarían por el proceso con más permisos (lo contrario del ADR 0005), y harían falta dos retransmisiones nuevas.
- **Un proceso de red aparte (descartado):** añade otro proceso que supervisar, sin ventaja real sobre la ventana.
- **El proceso del motor (descartado):** muere en cada cambio de ROM y, sin ROM, no existe.

### Identidad y códigos (decisión del usuario)

- **Sin cuentas.**
  - Cada jugador escribe un nombre, que se guarda en el equipo.
  - Se muestra siempre como texto, nunca como HTML.
  - Tiene una longitud máxima, comprobada en la app y en el servidor.
- **Código aleatorio de 6 caracteres**, sin caracteres que se confundan (O/0, I/1): por ejemplo, `K7QX2M`.
  - «Crear sala» genera un código en la app (`crypto.getRandomValues`) y entra.
  - La sala existe mientras haya alguien dentro: entrar con un código la crea si no existe. Así el código es **reutilizable**.
  - La app recuerda el último código, así que volver a vuestra sala es un clic.
- **Solo salas privadas:** entra quien tenga el código.
- **Hasta 8 jugadores por sala.**

### Versiones distintas (decisión del usuario: comprobación por capas)

- **Con el servidor.**
  - La app y el servidor comparten un número de protocolo de sala, y el servidor acepta un rango.
  - Si una app queda fuera del rango, el servidor la rechaza con un motivo claro: «actualiza la app» o «el servidor es más antiguo».
- **Dentro de la sala.**
  - Al entrar, cada jugador anuncia su nombre y la versión de la app.
  - Al cargar un juego, anuncia además lo que dice el ADR 0006 (`PeerHello`, ver «Anuncio de juego»): sistema, familia, motor, versión del juego, funcionalidades activas y la versión del formato de red de su familia.
  - Al cerrar el juego, retira ese anuncio.
  - Los jugadores se ven en la sala aunque las versiones no coincidan; la lista avisa.
- **Por funcionalidad.**
  - Cada funcionalidad decide si puede trabajar con cada jugador, mirando su anuncio. Si no puede, muestra el motivo en vez de fallar.
  - Todo mensaje que no se entiende se descarta.

### Alcance (decisión del usuario)

El de los objetivos y el «fuera de alcance» de arriba. El instalador va en un cambio aparte, justo después.

## Diseño

### Piezas

```
Cloudflare ── apps/rooms-server ──────────── Worker + Durable Object (una sala = un objeto)
                    │  WebSocket (protocolo de sala, ADR nuevo)
ventana ────── packages/adapters/network-websocket ── cliente de sala: protocolo, estados, reconexión
  │  interfaz de la sala (React, en apps/desktop)
  │  MessagePort (mensajes nuevos en apps/desktop/src/engine/protocol.ts)
motor ──────── puerto NETWORK (rediseñado) ── adaptador «proxy» sobre el canal con la ventana
                    │
               packages/features/friend-panel ── lógica (motor) + interfaz (ventana)
```

### Servidor de salas (`apps/rooms-server`, paquete nuevo)

- **Es un retransmisor y nunca interpreta lo que envían las funcionalidades.** Solo conoce el sobre del protocolo de sala.
- **Una sala es un Durable Object**, `idFromName(código)`, con la API de hibernación de WebSocket. Los datos de cada jugador (id, nombre, versión de la app, anuncio de juego) van en el *attachment* de su socket para sobrevivir a la hibernación.
- **Nada persiste:** cuando sale el último jugador, la sala no deja nada guardado.
- **Límites:**
  - código con el formato válido;
  - 8 jugadores;
  - tamaño máximo por mensaje (orientativo: 16 KiB);
  - ritmo máximo por conexión;
  - longitud máxima del nombre;
  - rango de versiones del protocolo.

  Lo que se pasa del límite se rechaza o se descarta con un motivo, sin tirar la sala.
- **Forma del código:** la lógica de la sala es código puro (sin Cloudflare ni Node), probado con vitest. Encima hay dos capas finas:
  - **Cloudflare:** el Worker y el Durable Object;
  - **Node:** un servidor local sobre `ws` (dependencia pequeña), para los tests de integración y para desarrollar con dos instancias.
- **Probar la capa de Cloudflare:** con dobles de la API de hibernación. No se instala el pool de pruebas de Workers, que pesa demasiado para el disco. Una prueba manual con `wrangler dev` es opcional.
- **Publicar:**
  - `wrangler.toml` en el paquete, con `wrangler` ejecutado con `pnpm dlx` (sin dependencia permanente);
  - instrucciones para el usuario, que hace `wrangler login` y publica;
  - la dirección publicada entra en la app en un commit pequeño al final.

### Protocolo de sala (propuesta; se cierra en el ADR)

JSON sobre WebSocket, con número de protocolo de sala `1`. Esbozo:

- **Conexión:** `wss://<servidor>/rooms/<CÓDIGO>?v=<protocolo>`.
- **App → servidor:**
  - `join {name, appVersion}`, que es el primer mensaje;
  - `game {hello: PeerHello | null}`, al empezar o terminar una sesión de juego;
  - `send {to: peerId | '*', channel, msg}`.
- **Servidor → app:**
  - `welcome {you, peers}` o `refused {reason}`, donde `reason` es `client-too-old`, `server-too-old`, `room-full`, `bad-code` o `bad-message`;
  - `peer-joined {peer}`, `peer-updated {peer}` (cambió de juego) y `peer-left {id}`;
  - `msg {from, channel, msg}`.
- **Ids de jugador:** cada conexión recibe un id nuevo que asigna el servidor. Un jugador que se reconecta es un jugador nuevo para los demás.
- **Validación:** la app valida cada mensaje del servidor con un analizador estricto y descarta el que no cuadra. `msg` llega a la funcionalidad como `unknown`.

### Cliente de sala (`packages/adapters/network-websocket`, paquete nuevo)

- Usa solo el `WebSocket` estándar, así que corre igual en la ventana de Electron y en un navegador.
- **Estados:** `fuera`, `conectando`, `en la sala`, `reconectando` y `rechazado (motivo)`.
- **Reconexión** con espera creciente (por ejemplo, de 1 s a 30 s), con el mismo código y el mismo nombre. Un rechazo definitivo (`client-too-old`, `room-full`, `bad-code`) no reintenta.
- **Exporta los tipos del protocolo,** que el servidor importa (`apps` puede depender de `adapters`).

### Datos de la red y procesos

- **Por dónde pasan.** Lo que llega por la red entra por la ventana, que está aislada y sin Node. Nunca pasa por el proceso principal.
- **Llegan al motor.** El motor es un `utilityProcess` con Node: carga el núcleo con koffi y escribe la partida. Ahí corre la lógica del panel de amigos, y ahí correrán las fases que escriban en la memoria a partir de datos del otro (tope de nivel, experiencia). Por eso la lógica de las funcionalidades de red se queda en el motor y no en la interfaz.
- **Cómo se protegen:**
  - lo que llega al motor son datos planos, copiados por el `MessagePort` (sin funciones ni prototipos);
  - la ventana valida el sobre del protocolo y la funcionalidad valida el contenido con un analizador estricto (tipos, rangos, longitudes);
  - nada que venga de la red decide archivos, rutas, ROMs ni código;
  - un dato inválido se descarta con un motivo para ese jugador.
- **Consecuencia:** el panel de amigos solo existe con tu juego cargado. Sin ROM, la lista de la sala sigue mostrando quién hay y a qué juega.

### Anuncio de juego (`PeerHello`, cambio de contrato del núcleo, con ADR)

- **Por qué cambia:** el tipo actual tiene un `protocol` ambiguo y un `capabilities` sin significado definido, y el núcleo no puede saber la versión del formato de red de Pokémon.
- **Forma propuesta:**

  ```ts
  interface PeerHello {
    systemId: string;
    familyId: string | null;
    engineId: string | null;
    versionId: string | null;
    label: string;               // lo que se muestra: «Pokémon Edición Plata SoulSilver (España)»
    familyWire: number | null;   // versión del formato común de su familia
    features: string[];          // ids de las funcionalidades activas en la sesión
  }
  ```

- **De dónde sale `familyWire`:** `FamilyPlugin` gana un campo opcional `wireVersion` (cambio de contrato del núcleo). La familia Pokémon lo rellena con su `WIRE_PROTOCOL`.
- **Quién lo construye:** el anfitrión del motor, al arrancar la sesión. Lo manda a la ventana dentro del mensaje `session` que ya existe.
- **Versiones de cada funcionalidad:** los mensajes de cada funcionalidad llevan su propio número de versión, `v`.

### Puerto `NETWORK` rediseñado (cambio de contrato del núcleo, con ADR)

- **Por qué cambia:** hoy el puerto tiene `join`, `leave`, `send` y `on`, pensados para que una funcionalidad entre en una sala. En este diseño la sala es de la app, no del juego, así que las funcionalidades ya no entran ni salen.
- **Qué ven las funcionalidades:**
  - quién hay en la sala y su anuncio de juego;
  - un **canal propio por funcionalidad**, igual que `UiBridge.channel(pluginId)`, para enviar a un jugador o a todos y para recibir.

  Esbozo:

  ```ts
  interface RoomPeer { id: string; name: string; appVersion: string; game: PeerHello | null }
  interface NetChannel { send(to: string | '*', msg: unknown): void; on(cb: (from: string, msg: unknown) => void): Disposable }
  interface Network {
    peers(): RoomPeer[];                       // los demás, sin uno mismo
    onPeers(cb: (peers: RoomPeer[]) => void): Disposable;
    channel(featureId: string): NetChannel;
  }
  ```

- **Fuera de una sala**, el puerto existe con la lista vacía. Si la plataforma no tiene red, no existe y las funcionalidades que lo piden salen «no disponibles» (ADR 0007).
- **El adaptador del motor** es un proxy sobre el canal con la ventana, siguiendo el patrón de `ui-bridge-electron`.
- **Mensajes nuevos entre la ventana y el motor** (`protocol.ts`, con `WINDOW_ORDERS` al día):
  - de la ventana al motor: quién hay en la sala y los mensajes que llegan;
  - del motor a la ventana: los mensajes para enviar, y el `PeerHello` de la sesión dentro del mensaje `session` que ya existe.
- **El motor sigue sin caerse** con datos de la ventana que no son órdenes. Ya hay un test que lo comprueba; hay que ampliarlo a los mensajes nuevos.

### Interfaz de la sala (ventana, `apps/desktop`)

- No es una funcionalidad de juego, porque existe sin ROM: vive en la app.
- **Contenido:**
  - campo de nombre;
  - «Crear sala», con el código visible y un botón para copiarlo;
  - «Unirse», que pide el código;
  - «Salir»;
  - la lista de jugadores, con su nombre, su juego (o «sin juego») y un aviso si la versión de la app es distinta;
  - el estado de la conexión, con el motivo si hay rechazo.
- **Se guardan** el nombre y el último código, en el mismo almacén que ya recuerda la última ROM o en el de la ventana: lo decide quien construye.
- **Dirección del servidor:**
  - una constante de compilación con la dirección publicada;
  - una opción de desarrollo `--rooms-url=` para apuntar al servidor local;
  - la CSP se genera con ese origen.

### Panel de amigos (`packages/features/friend-panel`, funcionalidad nueva con `/nueva-funcionalidad`)

- **Requisitos:** `requiresPorts: [UI_BRIDGE, NETWORK]` y `requires: []`. Como el panel de estado, muestra motivos en lugar de desactivarse.
- **Lógica (motor):**
  - Cada pocos fotogramas lee `POSITION` (con su mundo) y `PARTY`. Si algo ha cambiado desde el último envío, lo manda a todos por su canal.
  - Envía la posición como `WirePosition` y el equipo como una lista de `WirePartyMon` (formato común, ADR 0006; ver «Resumen del equipo»).
  - Cuando entra un jugador nuevo, le envía el estado actual.
  - Valida lo que recibe con los validadores de la familia. Si falla, descarta el mensaje y guarda el motivo para ese jugador.
- **Interfaz (ventana):** una tarjeta por jugador con su nombre y su juego, y después uno de estos estados:
  - su posición, en el mismo formato que el panel propio («Mapa N · X · Y»), solo si `sameWorld`; si no, «en otro mundo»;
  - su equipo, en el mismo formato que el panel propio;
  - o el motivo: «sin juego cargado», «no tiene el panel de amigos», «usa otro formato de datos de Pokémon», «aún no ha enviado datos».

  Todo se muestra como texto.
- **Compatibilidad:** el panel funciona con un jugador si su anuncio cumple tres condiciones:
  - incluye `friend-panel` en `features`;
  - tiene la misma familia;
  - tiene un `familyWire` que entiende.

  El número de mapa solo se compara si el mundo coincide.

### Resumen del equipo (`WirePartyMon`, formato de red de la familia, con ADR)

- **Qué es:** un resumen con lo que muestra el panel: `pid`, `species`, `nickname`, `level`, `hp` y `maxHp`. Valida tipos, rangos y longitud del mote.
- **Por qué un resumen y no el PK4 completo:**
  - `PARTY` solo da esos campos ya decodificados. Mandar el PK4 completo obligaría a cambiar `PARTY` en el motor y en la búsqueda de la familia.
  - Además, el PK4 completo reparte por el servidor datos que el panel no usa: el nombre y los ids del entrenador, los IVs y los movimientos.
  - Fabricar un PK4 a medias con `encodePartyPk4` haría que `format: 'pk4'` significara cosas distintas según la fase.
- **El PK4 completo** (`WirePokemon`) queda reservado para los intercambios, cuando lleguen.
- **Número de versión:** el formato de red de la familia sigue en `WIRE_PROTOCOL = 1`, porque aún no ha viajado nada por la red.

### El mundo de cada posición (cambio de capacidad, con ADR)

- Hoy `POSITION` da `mapId`, `x` e `y`, pero no el mundo que pide `WirePosition`.
- **Propuesta:** `POSITION` devuelve también `world`, y el motor HG/SS lo da como `johto`. Todos los mapas de HG/SS, incluido Kanto, comparten numeración, igual que LinkCable junta a HeartGold y SoulSilver en «Johto».
- El valor es **dato del motor o de la versión, nunca código de la funcionalidad**.

### ADRs que hacen falta (en el mismo cambio que los implementa)

1. **Transporte y servidor de salas:**
   - WebSocket con un retransmisor en Cloudflare Durable Objects;
   - el protocolo de sala y sus versiones;
   - los códigos;
   - los límites.
2. **El puerto `NETWORK` por canales, con la sala a nivel de app y la conexión en la ventana.**
   - Incluye el `PeerHello` redefinido y `FamilyPlugin.wireVersion`.
   - Amplía el ADR 0005 y deja en firme la parte del ADR 0006 que dejaba pendiente.
3. **El formato de red de la familia Pokémon:** `WirePartyMon` y `POSITION` con mundo.

### Pruebas

- **Lógica de la sala:** unitarias puras. Unirse, salir, el límite de 8, los rechazos, la retransmisión a uno o a todos (nunca al propio remitente) y los mensajes mal formados.
- **Capa de Cloudflare:** con dobles de la API de hibernación.
- **Cliente de sala:**
  - contra el servidor local en `localhost`: dos clientes en la misma sala se ven y se hablan;
  - la reconexión;
  - los rechazos definitivos no reintentan;
  - la validación de mensajes.
- **Proxy de `NETWORK` y protocolo ventana-motor:** sin caídas con datos que no son órdenes.
- **Panel de amigos:**
  - la lógica con un `NETWORK` falso: envía solo si hay cambios, envía al que entra y descarta lo inválido;
  - la interfaz con React Testing Library, incluidos motes con HTML, que se muestran como texto.
- **Prueba real con el juego:**
  - dos instancias contra el servidor local y luego contra el publicado, con `--rom`, `--press` y `--screenshot`;
  - **la segunda instancia usa otra carpeta de datos** (hace falta una opción para elegirla) **y una copia de la partida**, nunca la real.

## Decisiones de quien diseña (revisables)

- Los nombres de los paquetes nuevos: `apps/rooms-server`, `packages/adapters/network-websocket` y `packages/features/friend-panel`.
- El esbozo del protocolo, del puerto y de los estados del cliente. Se cierran en los ADRs.
- Los límites concretos del servidor (16 KiB, ritmo, longitud del nombre) y la espera de reconexión de 1 a 30 s.
- Probar Cloudflare con dobles y publicar con `pnpm dlx wrangler`, por el espacio en disco.
- `world = johto` para todo HG/SS.
- **La lógica de red en el motor.** Los datos de la red llegan al motor (que tiene Node), validados, pero nunca al proceso principal. Por eso el panel de amigos solo existe con tu juego cargado.
- **El equipo viaja como resumen** (`WirePartyMon`), no como PK4 completo.
- **La forma de `PeerHello`** y el campo `FamilyPlugin.wireVersion`.

## Lo que queda para quien construye

- Cómo dividir la fase en cambios (una rama por cambio) y en qué orden. Por ejemplo: servidor y cliente de sala con su ADR; puerto y cableado de la ventana con su interfaz y su ADR; panel de amigos con el mundo.
- Dónde guardar el nombre y el último código.
- Cómo pasar la dirección del servidor y generar la CSP en la compilación.
- La opción para usar otra carpeta de datos en la segunda instancia.
- El ritmo de lectura y envío del panel de amigos, por debajo de un segundo de retraso visible.
