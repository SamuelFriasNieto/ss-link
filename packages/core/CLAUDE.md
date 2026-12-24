# @ss-link/core

El núcleo. **No depende de ningún otro paquete y no sabe nada de ningún juego ni consola** (ADR 0001, 0003).

Ofrece:
- `MemoryView`, `resolveChain`: lectura de memoria por regiones con nombre y cadenas de punteros.
- `defineKey`, `Unavailable`, `unavailable`, `isUnavailable`, `Disposable`.
- `CapabilityRegistry`: capacidades con prioridad motor > familia; un `Unavailable` no tapa una implementación real (ADR 0009).
- `PortRegistry` y los puertos `EMULATOR`, `MEMORY`, `STORAGE`, `UI_BRIDGE`, `NETWORK` y `ROM` (`ports.ts`). `Memory.read` (y `ctx.memory`) puede leer solo un trozo: quien lea en cada fotograma, que pida solo lo suyo (ADR 0028). `NETWORK` (ADR 0013): la sala es de la app; una funcionalidad ve `peers()` y habla por `channel(featureId)`. Lo que llega es `unknown`: se valida. `ROM` (ADR 0035): la ROM cargada, de solo lectura, asíncrona y a trozos; nunca la leas entera.
- `peerHello`: el anuncio de juego de una sesión (`PeerHello`), con la familia del motor y su `wireVersion`. Lo llama quien aloja la sesión, no `startSession`.
- `parseRoomPeer`, `parsePeerHello`, `cleanName`, `isRoomId`, `ROOM_LIMITS` (`room.ts`): validan lo que dicen de sí mismos los jugadores de una sala. Quien implementa `NETWORK` solo entrega jugadores validados.
- `WIDE_VIEW` (`video.ts`, ADR 0064): la única capacidad del núcleo. Enseñar más mundo a los lados: la ofrece el motor y la usa la app antes de cada fotograma.
- `EventBus` y `CoreEvents`. `frame` es «el juego ha avanzado», a ritmo normal aunque vaya acelerado (ADR 0021): úsalo para lo que toca hacer cada cierto tiempo, no para contar fotogramas emulados.
- Tipos de plugin (`SystemPlugin`, `FamilyPlugin`, `EnginePlugin`, `FeaturePlugin`, `Plugins`) y `identifyRom` / `startSession` (aísla los fallos de cada plugin; `requires` = capacidades, `requiresPorts` = puertos).
- `sha1Hex` (Web Crypto).

Reglas:
- Nada de `node:*`, Electron, koffi, DOM ni React. Solo APIs estándar que existen en Node y en el navegador.
- **Todo `src/` es contrato**: cualquier cambio pide revisión, y un puerto o capacidad nuevos o cambiados, un ADR.
