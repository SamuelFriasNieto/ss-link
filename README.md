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

## Licencia

GPLv3 (el núcleo melonDS DS también lo es).
