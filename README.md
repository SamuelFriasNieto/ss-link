# ss-link

App de escritorio propia para jugar a Pokémon SoulSilver con amigos por internet, al estilo de LinkCable. Se construye por fases.

**Fase 1 (hecha):** el juego corre en la app (núcleo libretro melonDS DS) y un panel muestra en directo mapa, coordenadas y equipo leídos de la memoria.

## Requisitos

- Windows 11 x64, Node 24, pnpm 10.
- Tu propia ROM de Pokémon SoulSilver (versión española, código `IPGS`). **Las ROMs no se incluyen ni se suben al repositorio.**

## Puesta en marcha

```bash
npm i -g pnpm   # una vez, si no tienes pnpm
pnpm install
pnpm fetch-core  # descarga el núcleo melonDS DS a cores/
pnpm test
```

## Jugar

```bash
pnpm --filter @ss-link/desktop start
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

Opciones de desarrollo (útiles para probar sin hacer clic):

```bash
cd apps/desktop
pnpm build
electron . --rom="F:/ruta/al/juego.nds" --screenshot=captura.png --after=15000
```

`--rom` carga la ROM al abrir; `--press=6700:Enter,8900:KeyX` pulsa teclas (`KeyboardEvent.code`) a esos milisegundos; `--screenshot` guarda una captura tras `--after` milisegundos y cierra la app (guardando la partida). Si Windows no deja capturar la ventana, guarda el canvas del juego y el texto de la interfaz (`.txt`).

La partida guardada dentro del juego se escribe en `%APPDATA%\ss-link\saves\` cada pocos segundos si cambia, y siempre al cerrar la ventana.

### BIOS

melonDS DS arranca sin BIOS reales (usa sustitutos libres). Si algún juego falla, copia tus propios `bios7.bin`, `bios9.bin` y `firmware.bin` a `%APPDATA%\ss-link\system\`.

## Cómo encontrar direcciones

Las direcciones de cada versión del juego están en `data/roms/<código>.json` (SoulSilver España = `IPGS`). El juego coloca sus datos en un sitio distinto en cada carga, así que cada dato se guarda como una **cadena de punteros**: `base` es una dirección fija que contiene un puntero; a lo que apunta se le suma cada desplazamiento de `offsets`.

Lo que ya sabemos de `IPGS`: `0x021118C0` apunta al bloque de datos de la partida. En `+0xA0` está el equipo y en `+0x1244` la posición (mapa, entrada, x, y; 4 bytes cada uno).

**1. Encontrar el valor con el explorador** (panel derecho de la app):

1. **Nueva búsqueda** con el ancho adecuado (16 bits para coordenadas).
2. Haz que el valor cambie y filtra: *Ha subido* / *Ha bajado* (con "en 1" para quitar ruido) / *No ha cambiado*.
3. Repite hasta que queden pocos candidatos.

**2. Hacerla estable.** Una dirección encontrada así suele dejar de valer al recargar el juego. Dos formas:

- **En la app:** *Punteros* sobre el candidato y luego *Punteros a este* para subir niveles. Prueba la cadena tras reiniciar.
- **Con los scripts de `tools/`** (más fiable): `tools/headless.js` arranca el juego sin ventana con una **copia** de tu `.sav`, sigue un plan de pulsaciones (ver `tools/plan-ejemplo.json`) y vuelca la RAM. Hazlo en 2-3 sesiones con tiempos distintos y pasa los volcados a `tools/chains.py`, que lista los punteros que llegan al dato en **todas** las sesiones:

```bash
pnpm build
node tools/headless.js "$PWD" "ruta/a/la.rom.nds" copia.sav salida tools/plan-ejemplo.json
python tools/chains.py salida runA-a:0x0227D51C runB-a:0x0227D46C
```

## Licencia

GPLv3 (el núcleo melonDS DS también lo es).
