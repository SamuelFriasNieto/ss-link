// Punto de entrada del proceso del motor (utilityProcess de Electron): conecta runEngineProcess con Electron.
import { LibretroEmulator, separateCoreThreads } from '@ss-link/adapter-libretro-desktop';
import { FsStorage } from '@ss-link/adapter-storage-fs';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { plugins } from '../plugins';
import { EngineHost } from './host';
import { readGame } from './reading';
import { missingCoreMessage } from './missing-core';
import { romFile } from './rom-file';
import { runEngineProcess, type ParentLike } from './process';

/** Null en desarrollo. Lo pone build.mjs al compilar. */
declare const __PRODUCT__: object | null;

separateCoreThreads(); // antes de cargar el núcleo, que crea el hilo que dibuja

runEngineProcess(process.parentPort as unknown as ParentLike, (config, post) => {
  if (!existsSync(config.dll)) throw new Error(missingCoreMessage(config.dll, { release: __PRODUCT__ !== null }));
  const system = plugins.systems.find((s) => s.id === 'nds')!;
  const emulator = new LibretroEmulator(config.dll, { system: config.system, save: config.saves }, system.memoryMap, { resolution: config.resolution });
  return new EngineHost({
    emulator,
    coreVersion: emulator.coreVersion(),
    resolution: () => ({ wanted: config.resolution, shown: emulator.resolution }),
    storage: new FsStorage(config.storageRoot),
    plugins,
    // MessagePortMain no transfiere ArrayBuffers: se copian (~0,4 MB por fotograma, y 3,5 al triple de resolución).
    post,
    readRom: async (path) => new Uint8Array(await readFile(path)),
    romReader: romFile,
    probe: __PRODUCT__ === null ? readGame : undefined,
  });
});

process.on('unhandledRejection', (err) => console.error('Rechazo sin capturar en el motor:', err));
