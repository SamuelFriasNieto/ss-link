# Fase 1: app de escritorio con emulador y lectura de memoria de SoulSilver

Fecha: 2026-12-07
Estado: borrador para aprobación

## Intención

Crear un proyecto propio al estilo de LinkCable para jugar a Pokémon SoulSilver con un amigo por internet, al que se puedan ir añadiendo funciones con el tiempo (verse en el mapa, intercambios, combates, cooperativo, reglas tipo tope de nivel...).

Esta fase pone la base sobre la que se construye todo lo demás:

1. Una app de escritorio propia que ejecuta el juego (imagen, sonido y controles).
2. La capacidad de leer, en directo, el estado del juego desde la memoria: mapa, coordenadas y equipo.

Los dos jugadores usarán la **ROM española** de SoulSilver (código de juego `IPGS`).

## Objetivos

- App de escritorio para Windows que carga una ROM `.nds` elegida por el usuario y la ejecuta a velocidad normal, con sonido, teclado y pantalla táctil manejada con el ratón.
- La partida guardada del juego se conserva en disco entre sesiones.
- Un panel lateral que muestra en directo:
  - el mapa actual (número y, si se conoce, nombre),
  - las coordenadas X/Y del jugador,
  - el equipo: especie, nivel, PS actuales/máximos y mote de cada Pokémon.
- Un **explorador de memoria** dentro de la app para encontrar direcciones en la ROM española: búsqueda por valor, filtrado por "ha cambiado / no ha cambiado / ha subido / ha bajado", y búsqueda de punteros a una dirección. Esta herramienta servirá en todas las fases.
- Las direcciones encontradas se guardan en un archivo de datos por versión de ROM, no escritas a mano en el código.

## Fuera de esta fase

- Red, salas, segundo jugador y servidor.
- Escribir en la memoria del juego o llamar a funciones del juego.
- Mandos, reasignar teclas desde la interfaz, partidas guardadas en la nube, estados guardados (save states), avance rápido.
- Instalador o actualizaciones automáticas. Basta con arrancar con `npm start`.
- Otras ROMs o versiones (HeartGold, USA, etc.). El formato de datos debe permitirlas más adelante, pero no se prueban ahora.

## Anti-objetivos

- **No distribuir ROMs.** Ninguna ROM, BIOS ni partida se sube al repositorio. Cada jugador carga la suya.
- **No reescribir un emulador.** El emulador es un núcleo existente; nuestro código es el "frontend" y la lógica del juego.
- **No depender de la versión USA.** Las direcciones de la decompilación de pret son una guía para saber qué buscar, no la fuente de las direcciones.
- **No dejar el proyecto cerrado a esta fase.** Si algo obliga a rehacer la base para la fase 2 (red) o la 4 (combates), está mal planteado.

## Restricciones

- Windows 11, x64. Disponibles: Node 24, Python 3.12, git. No hay compilador de C++ instalado: todo lo nativo debe venir ya compilado.
- El núcleo melonDS DS es GPLv3. Si se distribuye la app junto con el núcleo, el proyecto debe ser GPLv3. Se adopta GPLv3 desde el principio.
- Los Pokémon en memoria (formato PK4, 236 bytes en el equipo) están cifrados y barajados. Hay que descifrarlos para leerlos.
- Las direcciones de los datos del juego en la RAM de la DS no son fijas: muchas viven en memoria dinámica y se alcanzan siguiendo punteros. Una dirección encontrada en una sesión puede no valer en la siguiente.

## Enfoques considerados

| Enfoque | Ventajas | Inconvenientes |
|---|---|---|
| **A. BizHawk + Lua + servidor Node** | Resultados en una tarde, sin escribir frontend. | Lua no puede llamar a funciones del juego (necesario para meter al amigo en el mapa); interfaz ajena; el amigo depende de configurar BizHawk; acabaría desechándose. |
| **B. App propia Electron + núcleo libretro ya compilado** (elegido) | Control total de memoria, ejecución, interfaz y red; un solo programa para los dos jugadores; crece sin rehacer la base. Es la arquitectura de LinkCable de escritorio. | Una o dos sesiones de trabajo extra para imagen, sonido y controles antes de ver los datos. |
| **C. Versión web (núcleo en WebAssembly)** | El amigo solo abre un enlace. | Requiere compilar el emulador a WebAssembly y alojar un servidor: el camino más largo para empezar. |

**Elegido por el usuario: B.** La lógica del juego (direcciones, descifrado de Pokémon, etc.) se escribe separada del emulador, para poder reutilizarla si algún día se hace la versión web.

## Diseño (decisiones tomadas)

### Tecnología

- **Electron + TypeScript.** Decisión del usuario (enfoque B) y del asistente (lenguaje).
- **Núcleo: melonDS DS** (`melondsds_libretro.dll`), descargado ya compilado del buildbot de libretro. Da acceso a la memoria principal (`RETRO_MEMORY_SYSTEM_RAM`) y soporta la conexión inalámbrica local, un posible camino para los combates en la fase 4. **Plan B:** el núcleo DeSmuME de libretro, con la misma interfaz. *(Decisión del asistente.)*
- **Carga de la DLL desde Node con `koffi`** (FFI sin compilar nada). *(Decisión del asistente.)*
- **Obtención del núcleo:** un script `npm run setup` descarga la DLL del buildbot de libretro a una carpeta ignorada por git (`cores/`). Así el repositorio no contiene binarios de terceros. *(Decisión del asistente.)*

### Piezas

1. **Anfitrión libretro** (`src/core/`). Carga la DLL, implementa los callbacks de libretro (entorno, vídeo, audio, entrada) y expone una API pequeña: `loadGame(rutaRom)`, `runFrame()`, `getRam(): Uint8Array` (vista directa sobre los 4 MB de RAM principal, que en la DS empieza en `0x02000000`), `saveSram()`, `unload()`.
2. **Bucle de emulación y presentación** (`src/renderer/`). Ejecuta un fotograma cada ~16,7 ms (la DS va a ~59,83 fps), pinta las dos pantallas en un `<canvas>`, reproduce el audio con Web Audio y traduce teclado y ratón a la entrada de libretro (botones + puntero para la pantalla táctil).
3. **Lógica del juego** (`src/game/`). No depende de Electron ni del núcleo, solo de "un array de bytes que es la RAM" y de una tabla de direcciones. Incluye:
   - descifrado y lectura de Pokémon PK4 (con verificación de la suma de comprobación),
   - lectura de mapa y coordenadas,
   - tablas de nombres (especies en español, nombres de mapas cuando se conozcan).
4. **Tabla de direcciones por versión** (`data/roms/IPGS.json`, o con clave por hash de la ROM). Cada dato se describe como dirección fija o como cadena de punteros (`base`, `offsets`). La rellena el usuario con el explorador de memoria.
5. **Panel de estado** (interfaz). Muestra mapa, X/Y y equipo, refrescando unas 10 veces por segundo.
6. **Explorador de memoria** (interfaz + lógica). Hace una instantánea de la RAM, filtra (igual a valor X, cambiado, sin cambiar, mayor, menor; tamaños de 8, 16 y 32 bits), lista los candidatos, vigila direcciones y busca punteros que apuntan a una dirección o cerca de ella (para construir cadenas de punteros estables).

### Cómo se encontrará cada dato en la ROM española

- **Equipo:** se busca de forma automática recorriendo la RAM en busca de bloques de 236 bytes que sean un Pokémon válido al descifrarlos (la suma de comprobación cuadra). Precedidos del número de Pokémon del equipo, identifican el equipo sin depender de direcciones fijas. Después se busca un puntero estable hacia él con el explorador.
- **Coordenadas y mapa:** con el explorador. Andar en una dirección y filtrar por "ha subido en 1" o "ha bajado en 1"; cambiar de mapa y filtrar por "ha cambiado". La decompilación pret/pokeheartgold dice qué estructura las contiene (el jugador en el mundo, `sFieldSystem`), para saber qué buscar.

### Partidas guardadas

La memoria de guardado (`RETRO_MEMORY_SAVE_RAM`) se escribe a un `.sav` junto a la ROM, o en una carpeta de la app, al cerrar y cada cierto tiempo si ha cambiado. Al cargar la ROM se restaura. Si el núcleo ya gestiona el guardado por su cuenta en el directorio que le damos, se usa eso.

### BIOS y firmware

melonDS DS puede arrancar sin BIOS reales (usa sustitutos libres). Se usa así; si algo falla, la app permite indicar una carpeta de sistema con BIOS propias del usuario.

### Cuándo está terminada la fase

- `npm start` abre la app, se elige la ROM y el juego corre a velocidad normal, con sonido, teclado y pantalla táctil.
- Al cerrar y volver a abrir, la partida guardada en el juego sigue ahí.
- El panel muestra mapa, X/Y y equipo. Al andar, X/Y cambian al instante y coinciden con lo que se ve. Al curar o recibir daño, los PS cambian. Al capturar un Pokémon, aparece en el equipo.
- Los datos siguen funcionando tras cerrar y abrir la app (las direcciones son cadenas de punteros estables, no direcciones de una sola sesión).
- Pruebas automáticas para la lógica sin emulador: descifrado PK4 con un ejemplo conocido, lectura de cadenas de punteros y filtros del explorador sobre RAM falsa.

## Lo que queda a criterio de quien lo construya

- Disposición exacta de la ventana y estilo visual (que sea legible; no hace falta que sea bonito).
- Asignación de teclas por defecto (documentarla en el README).
- Estrategia de sincronización del audio (búfer en anillo, ajuste de ritmo) mientras suene sin cortes apreciables.
- Si el bucle corre en el proceso de la ventana (con Node activado en el preload, como LinkCable) o en un hilo aparte, mientras no se note en la fluidez.
- Fuente de los nombres de especies en español (tabla incluida en el repositorio).
- Formato exacto del JSON de direcciones, siempre que admita direcciones fijas y cadenas de punteros.
- Configurar `.gitignore` para que nunca entren ROMs (`*.nds`), partidas (`*.sav`), BIOS ni DLLs del núcleo.
