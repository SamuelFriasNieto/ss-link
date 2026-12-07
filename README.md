# ss-link

App de escritorio propia para jugar a Pokémon SoulSilver con amigos por internet, al estilo de LinkCable. Se construye por fases.

**Fase 1 (en curso):** el juego corre en la app (núcleo libretro melonDS DS) y un panel muestra en directo mapa, coordenadas y equipo leídos de la memoria.

## Requisitos

- Windows 11 x64, Node 24.
- Tu propia ROM de Pokémon SoulSilver (versión española, código `IPGS`). **Las ROMs no se incluyen ni se suben al repositorio.**

## Puesta en marcha

```bash
npm install
npm run setup   # descarga el núcleo melonDS DS a cores/
npm test
```

## Jugar

```bash
npm start
```

Pulsa **Cargar ROM** y elige tu `.nds`. La próxima vez aparece el botón **Última ROM**.

| Tecla | Botón DS |
|---|---|
| Flechas | Cruceta |
| X | A |
| Z | B |
| S | X |
| A | Y |
| Q / W | L / R |
| Enter | Start |
| Shift derecho | Select |
| Ratón sobre la pantalla de abajo | Pantalla táctil |

La partida guardada dentro del juego se escribe en `%APPDATA%\ss-link\saves\` cada pocos segundos si cambia, y siempre al cerrar la ventana.

### BIOS

melonDS DS arranca sin BIOS reales (usa sustitutos libres). Si algún juego falla, copia tus propios `bios7.bin`, `bios9.bin` y `firmware.bin` a `%APPDATA%\ss-link\system\`.

## Licencia

GPLv3 (el núcleo melonDS DS también lo es).
