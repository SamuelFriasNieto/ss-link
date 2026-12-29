// Punto de entrada del proceso del motor (utilityProcess de Electron): conecta runEngineProcess con Electron.
import { openEmulator, separateCoreThreads } from '@ss-link/adapter-libretro-desktop';
import { FsStorage } from '@ss-link/adapter-storage-fs';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { plugins } from '../plugins';
import { consoleFor } from './console-for';
import { EngineHost } from './host';
import { readGame } from './reading';
import { romFile } from './rom-file';
import { runEngineProcess, type ParentLike } from './process';

/** Null en desarrollo. Lo pone build.mjs al compilar. */
declare const __PRODUCT__: object | null;

separateCoreThreads(); // antes de cargar el núcleo, que crea el hilo que dibuja

runEngineProcess(process.parentPort as unknown as ParentLike, (config, post, romPath) => {
  const system = consoleFor(romPath, plugins, config.cores, { release: __PRODUCT__ !== null, locale: config.locale, exists: existsSync });
  const emulator = openEmulator(system, config.cores, { system: config.system, save: config.saves }, { resolution: config.resolution, locale: config.locale });
  return new EngineHost({
    emulator,
    coreVersion: emulator.coreVersion(),
    resolution: () => ({ wanted: config.resolution, shown: emulator.resolution }),
    storage: new FsStorage(config.storageRoot),
    plugins,
    // MessagePortMain no transfiere ArrayBuffers: se copian (~0,4 MB por fotograma, y 3,5 al triple de resolución).
    post,
    readRom: async (path) => new Uint8Array(await readFile(path)),
    romFile,
    locale: config.locale,
    probe: __PRODUCT__ === null ? readGame : undefined,
  });
});

process.on('unhandledRejection', (err) => console.error('Rechazo sin capturar en el motor:', err));
