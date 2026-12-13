# @ss-link/adapter-libretro-desktop

Adaptador de escritorio del emulador (capa `adapter`): `LibretroEmulator` implementa los puertos `Emulator` y `Memory` sobre un núcleo libretro (DLL) cargado con koffi.

- **Electron prohíbe las vistas directas sobre memoria nativa**: todo se copia (`readNative`/`writeNative`, por trozos de 32 MiB porque koffi no admite arrays de más de 64 Mi). El test `libretro.electron.test.ts` lo comprueba dentro del runtime de Electron.
- **Un proceso, una ROM** (ADR 0005): tras `unload()` no se vuelve a cargar; el núcleo no tolera reiniciarse en el mismo proceso.
- Solo se lee y se escribe la región principal (`retro_get_memory_data(SYSTEM_RAM)`). Escribir sobre código que el juego ya ha ejecutado no sirve: el JIT puede tener una copia.
- **Las opciones del núcleo hay que aceptarlas** (`core-options.ts`): si se rechaza su anuncio, melonDS DS arranca sin JIT y va a la mitad de velocidad. `CoreOptions` recibe los valores que se quieran cambiar; del resto, el núcleo usa el suyo.
- **Dos hilos** (ADR 0027): el núcleo emula en uno y dibuja el 3D en otro. Si comparten un núcleo físico, cada fotograma tarda un 40 % más. `separateCoreThreads` (`cpu-placement.ts`) lo evita; es un ajuste de todo el proceso y solo lo llama el del motor. Al medir rendimiento, llámala también: sin ella, los números bailan solos.
- **La hora de la consola** (ADR 0026, `core-clock.ts`): el núcleo arranca con el reloj sincronizado y lee la hora del PC en cada fotograma; para dejarla fija se cambia la zona horaria de `msvcrt.dll`, la biblioteca de C que usa el núcleo (no la de Node ni la de Electron). Nunca antes de cargar el juego: se perdería. Si al subir de versión del núcleo falla `clock-hour.test.ts`, es que ya no lee la hora de ahí.
- **Estados de guardado** (ADR 0025): `saveState`/`loadState` con `retro_serialize*`. El tamaño se pide cada vez (solo vale con la ROM cargada). **melonDS no comprueba el contenido** de un estado: con uno dañado lo acepta o se cuelga, y acepta el de otra ROM. Por eso el adaptador los sella con CRC-32 (`state-seal.ts`) y no da al núcleo uno dañado; de qué ROM es lo comprueba quien carga. Unos 18 MiB cada uno. Los tests con el núcleo cargado van en su propio archivo: un proceso, una ROM.
- Los tests con la DLL real se saltan si no existe `cores/melondsds_libretro.dll` (`pnpm fetch-core`).
