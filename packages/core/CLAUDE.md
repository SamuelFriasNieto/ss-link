# @ss-link/core

El núcleo. **No depende de ningún otro paquete y no sabe nada de ningún juego ni consola** (ADR 0001, 0003).

Ofrece:
- `MemoryView`, `resolveChain`: lectura de memoria por regiones con nombre y cadenas de punteros.
- `defineKey`, `Unavailable`, `unavailable`, `isUnavailable`, `Disposable`.
- `CapabilityRegistry`: capacidades con prioridad motor > familia; un `Unavailable` no tapa una implementación real (ADR 0009).
- `PortRegistry` y los puertos `EMULATOR`, `MEMORY`, `STORAGE`, `UI_BRIDGE`, `NETWORK` (`ports.ts`).
- `EventBus` y `CoreEvents`.
- Tipos de plugin (`SystemPlugin`, `FamilyPlugin`, `EnginePlugin`, `FeaturePlugin`, `Plugins`) y `identifyRom` / `startSession` (aísla los fallos de cada plugin; `requires` = capacidades, `requiresPorts` = puertos).
- `sha1Hex` (Web Crypto).

Reglas:
- Nada de `node:*`, Electron, koffi, DOM ni React. Solo APIs estándar que existen en Node y en el navegador.
- **Todo `src/` es contrato**: cualquier cambio pide revisión, y un puerto o capacidad nuevos o cambiados, un ADR.
