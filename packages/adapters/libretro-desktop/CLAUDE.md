# @ss-link/adapter-libretro-desktop

Adaptador de escritorio del emulador (capa `adapter`): `LibretroEmulator` implementa los puertos `Emulator` y `Memory` sobre un núcleo libretro (DLL) cargado con koffi.

- **Electron prohíbe las vistas directas sobre memoria nativa**: todo se copia (`readNative`/`writeNative`, por trozos de 32 MiB porque koffi no admite arrays de más de 64 Mi). El test `libretro.electron.test.ts` lo comprueba dentro del runtime de Electron.
- **Un proceso, una ROM** (ADR 0005): tras `unload()` no se vuelve a cargar; el núcleo no tolera reiniciarse en el mismo proceso.
- Solo se lee la región principal (`retro_get_memory_data(SYSTEM_RAM)`).
- Los tests con la DLL real se saltan si no existe `cores/melondsds_libretro.dll` (`pnpm fetch-core`).
