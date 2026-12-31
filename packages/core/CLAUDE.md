# @ss-link/core

El núcleo. **No depende de ningún otro paquete y no sabe nada de ningún juego ni consola** (ADR 0001, 0003).

Ofrece:
- `MemoryView`, `resolveChain`: lectura de memoria por regiones con nombre y cadenas de punteros.
- `defineKey`, `Unavailable`, `unavailable`, `isUnavailable`, `Disposable`.
- `CapabilityRegistry`: capacidades con prioridad motor > familia; un `Unavailable` no tapa una implementación real (ADR 0009).
- `PortRegistry` y los puertos `EMULATOR`, `MEMORY`, `STORAGE`, `UI_BRIDGE`, `NETWORK` y `ROM` (`ports.ts`). `Memory.read` (y `ctx.memory`) puede leer solo un trozo: quien lea en cada fotograma, que pida solo lo suyo (ADR 0028). Una región puede tener huecos: entonces solo se lee a trozos (ADR 0074). `NETWORK` (ADR 0013): la sala es de la app; una funcionalidad ve `peers()` y habla por `channel(featureId)`. Lo que llega es `unknown`: se valida. `ROM` (ADR 0035): la ROM cargada, de solo lectura, asíncrona y a trozos; nunca la leas entera. `RomFile` (ADR 0072) es lo mismo más su huella, para identificarla: la da quien lee el archivo. `Emulator.load` con `null` en lugar de los bytes: el emulador abre el archivo.
- `InputState.stick` es el joystick de la consola que lo declara en `SystemPlugin.stick` (ADR 0076).
- `peerHello`: el anuncio de juego de una sesión (`PeerHello`), con la familia del motor y su `wireVersion`. Lo llama quien aloja la sesión, no `startSession`.
- `parseRoomPeer`, `parsePeerHello`, `cleanName`, `isRoomId`, `ROOM_LIMITS` (`room.ts`): validan lo que dicen de sí mismos los jugadores de una sala. Quien implementa `NETWORK` solo entrega jugadores validados.
- `STATE_LOCK` (`state-lock.ts`, ADR 0082): hay algo en marcha con otro jugador, y la app no toca los estados ni la partida.
- `WIDE_VIEW` (`video.ts`, ADR 0064), `SAVE_REPAIR` (`save-repair.ts`, ADR 0077) y `SAVE_CHECK` (`save-check.ts`, ADR 0081): las capacidades del núcleo, porque las usa la app. La primera, enseñar más mundo a los lados: la app la llama antes de cada fotograma. La segunda, saber si el juego se ha atascado al cargar la partida y dar una copia que sí carga. La tercera, si un archivo es una partida de este juego.
- `EventBus` y `CoreEvents`. `frame` es «el juego ha avanzado», a ritmo normal aunque vaya acelerado (ADR 0021): úsalo para lo que toca hacer cada cierto tiempo, no para contar fotogramas emulados.
- Tipos de plugin (`SystemPlugin`, `FamilyPlugin`, `EnginePlugin`, `FeaturePlugin`, `Plugins`) y `identifyRom` / `startSession` (aísla los fallos de cada plugin; `requires` = capacidades, `requiresPorts` = puertos).
- `systemFor`: la consola de un archivo por su extensión, antes de leerlo (ADR 0074). `readHeader` da null si la ROM no es de la consola, y falla con un mensaje, en el idioma que recibe, si lo es pero no sirve.
- `Locale` (ADR 0075): los idiomas de la app. `startSession` lo recibe y los plugins lo leen en `ctx.locale` para escribir avisos y motivos. `COLON` son los dos puntos de cada idioma, con el espacio duro que lleva delante el francés: úsalo donde el código junte dos partes. Los textos del núcleo están en `src/texts/`.
- `sha1Hex` (Web Crypto) y `romBytes`: el `RomFile` de una ROM que ya está en memoria, para tests y herramientas.

Reglas:
- Nada de `node:*`, Electron, koffi, DOM ni React. Solo APIs estándar que existen en Node y en el navegador.
- **Todo `src/` es contrato**: cualquier cambio pide revisión, y un puerto o capacidad nuevos o cambiados, un ADR.
