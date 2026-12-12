# @ss-link/desktop

La app de escritorio (capa `app`, raíz de composición). Electron con el motor en un `utilityProcess` y la ventana aislada (ADR 0005).

- `src/plugins.ts`: la lista fija de plugins (lógica, en el motor). `src/renderer/features.ts`: sus interfaces, por id.
- `src/main/`: proceso principal. Ventana sin Node, un motor por ROM (`supervisor.ts`), ROMs solo las que entrega la app (`rom-access.ts`). Opciones de desarrollo: `--rom`, `--press`, `--screenshot`, `--after`, `--rooms-url` (solo un servidor local, `rooms-url.ts`) y `--data-dir` (otra carpeta de datos para una segunda instancia).
- `src/engine/`: el motor. `protocol.ts` es el contrato con la ventana: lo que la ventana puede mandar está en `WINDOW_ORDERS`. El anfitrión da a los plugins los puertos `EMULATOR`, `MEMORY`, `STORAGE`, `UI_BRIDGE` y `NETWORK` (proxy de la sala, que vuelve a validar lo que llega), y manda el anuncio de juego (`peerHello`) en el mensaje `session`.
- `src/renderer/`: la ventana. **La sala es de la app** (ADR 0013): `RoomClient` vive en la ventana, `Room.tsx` es su interfaz y `room-link.ts` la une con el motor de cada momento. Los datos de otros jugadores nunca pasan por el proceso principal.
- `rooms.json`: la dirección del servidor de salas publicado (`wss://…`); vacía, la app funciona sin salas. `build.mjs` genera con ella la CSP de la ventana (`src/build/csp.ts`): `connect-src` solo deja ese servidor y uno local. La forma válida de la dirección está en un solo sitio (`isRoomsServerUrl`, en `src/build/csp.ts`). Pendiente para el instalador: quitar el servidor local de la CSP en las versiones publicadas.
