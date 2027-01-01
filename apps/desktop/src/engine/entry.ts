// Punto de entrada del proceso del motor (utilityProcess de Electron): conecta runEngineProcess con Electron.
import { openEmulator, separateCoreThreads } from '@ss-link/adapter-libretro-desktop';
import { FsStorage } from '@ss-link/adapter-storage-fs';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { toFailure, watchConsole, type Failure } from '../failure';
import { plugins } from '../plugins';
import { consoleFor } from './console-for';
import { EngineHost } from './host';
import { readGame } from './reading';
import { rememberSha1 } from './rom-file';
import { runEngineProcess, type ParentLike } from './process';

/** Null en desarrollo. Lo pone build.mjs al compilar. */
declare const __PRODUCT__: object | null;

const release = __PRODUCT__ !== null;

// Los errores y lo que va mal en el juego los envía el proceso principal (ADR 0079).
const report = (failure: Failure) => process.parentPort.postMessage({ t: 'failure', failure });
watchConsole(console, report);
process.on('uncaughtExceptionMonitor', (err) => report(toFailure(['Error sin capturar en el motor:', err])));

separateCoreThreads(); // antes de cargar el núcleo, que crea el hilo que dibuja

runEngineProcess(process.parentPort as unknown as ParentLike, (config, post, romPath) => {
  const system = consoleFor(romPath, plugins, config.cores, { release, locale: config.locale, exists: existsSync });
  const emulator = openEmulator(system, config.cores, { system: config.system, save: config.saves }, { resolution: config.resolution, locale: config.locale });
  return new EngineHost({
    emulator,
    coreVersion: emulator.coreVersion(),
    resolution: () => (emulator.canUpscale ? { wanted: config.resolution, shown: emulator.resolution } : null),
    storage: new FsStorage(config.storageRoot),
    plugins,
    // MessagePortMain no transfiere ArrayBuffers: se copian (~0,4 MB por fotograma, y 3,5 al triple de resolución).
    post,
    readRom: async (path) => new Uint8Array(await readFile(path)),
    romFile: rememberSha1(join(config.storageRoot, 'huellas.json')),
    locale: config.locale,
    problem: (problem, details) => process.parentPort.postMessage({ t: 'problem', problem, details }),
    probe: release ? undefined : readGame,
  });
});

process.on('unhandledRejection', (err) => console.error('Rechazo sin capturar en el motor:', err));
