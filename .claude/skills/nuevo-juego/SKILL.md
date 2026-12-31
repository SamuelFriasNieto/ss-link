---
name: nuevo-juego
description: Añade soporte para una versión nueva de un juego (otra región o idioma de un juego con motor, p. ej. SoulSilver en inglés) o prepara un juego o una consola que aún no existen. Genera los datos de la versión a partir de la ROM y guía la búsqueda de direcciones de memoria. Úsala cuando el usuario quiera jugar con otra ROM, otra región, otro juego u otra consola, o escriba /nuevo-juego.
---

# Añadir un juego o una versión

Lo específico de una **versión** es **dato** (`packages/engines/<motor>/versions/<id>.json`, ADR 0008), nunca código. Un juego **nuevo** de una familia que ya existe es un motor nuevo; una **consola** nueva es un sistema nuevo (`packages/systems/`). Nunca subas al repositorio ROMs, partidas, BIOS ni núcleos.

1. **¿Qué es?** Pide al usuario la ruta de su ROM (no la copies al repositorio) y averígualo:
   - con `pnpm --filter @ss-link/tools headless -- <rom> <copia.sav> <salida> tools/headless/plan-ejemplo.json`, que imprime el código del juego y cómo lo reconoce un motor, con el nivel entre paréntesis: `exact` (huella conocida), `code` (mismo código que una versión conocida, etiqueta "no verificada"), `prefix` (juego del motor de otra región, sin datos) o "sin motor";
   - `code`: probablemente otra copia de una versión conocida; comprueba que mapa, casilla y equipo son correctos (los imprime `tools/headless` en cada paso `shot`) y, si es así, basta con una versión con su huella y las mismas direcciones (pasos 2 y 4);
   - `prefix` (p. ej. `IPGE`, SoulSilver en inglés, para `pokemon-gen4`): es una **versión nueva**. En HeartGold y SoulSilver la app ya encuentra sola el equipo y la posición (ADR 0018): comprueba con `tools/headless` que son correctos y, si lo son, añadir sus datos es opcional (pasos 2–5);
   - "sin motor": es un **motor nuevo** (o una consola nueva). Eso es un paquete nuevo con sus capacidades: planifícalo con el usuario antes (y con `/adr` si añade capacidades o un tipo de plugin), y usa `packages/engines/pokemon-gen4` de modelo.
2. **Genera los datos de la versión:** `node tools/scaffold/version.mjs <motor> <ruta.nds> "<Nombre de la versión>"`. Crea `versions/<id>.json` con la huella SHA-1, el código y el idioma, y las direcciones vacías. Todavía **no** lo registres: el motor rechaza versiones sin direcciones.
3. **Encuentra las direcciones** (`docs/herramientas.md`, "Cómo encontrar direcciones"). Pide al usuario una **copia** de su partida (`%APPDATA%\ss-link\saves\`, nunca el original):
   1. Encuentra el dato: `tools/headless` con un plan que vuelque la RAM entre movimientos (`plan-ejemplo.json` vuelca quieto, tras dos pasos a la derecha y tras uno abajo) y `pnpm --filter @ss-link/tools scan -- <salida> 16 runA-a sube runA-b sube runA-c igual runA-d` para la X. Añade pasos o el valor esperado (`runA-a=483`) hasta que queden pocos candidatos.
   2. Hazlo estable: `tools/headless` con 2–3 planes de pulsaciones de tiempos distintos (copia `tools/headless/plan-ejemplo.json`) vuelca la RAM; `python tools/chains.py <salida> runA-a:0x… runB-a:0x…` lista los punteros que llegan al dato en **todas** las sesiones.
   3. Las versiones de un mismo motor suelen compartir los desplazamientos dentro del bloque de datos y cambiar solo el puntero base: prueba primero los desplazamientos de una versión conocida (`soul-silver-es.json`).
4. **Rellena el JSON y regístralo** en `src/versions/index.ts` del motor, con un test que cargue la versión. Las comprobaciones de cordura del motor (equipo y posición con valores razonables) avisan si una dirección está mal.
5. **Comprueba con el juego real**: `tools/headless` con la ROM del usuario debe imprimir el mapa, la casilla y el equipo correctos, y en la app deben salir «Tu equipo» y los amigos en el mapa. Con un motor o una consola nuevos, o si el motor da una capacidad más, pon al día el mapa: `pnpm architecture`, y `tools/architecture/snapshot.txt` en el commit. Después `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build` y commit (la puerta pedirá revisión si toca contratos o pasa de ~20 líneas de código).
