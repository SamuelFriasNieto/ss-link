import type { SystemPlugin } from '@ss-link/core';
import { join } from 'node:path';
import { AZAHAR, type CoreProfile, MELONDS, MGBA } from './core-profiles';
import { LibretroEmulator, type EmulatorOptions } from './emulator';

/** El núcleo de cada consola, por el id de su sistema. */
const CORES = new Map([
  ['nds', MELONDS],
  ['3ds', AZAHAR],
  ['gba', MGBA],
]);

function profileFor(systemId: string): CoreProfile {
  const profile = CORES.get(systemId);
  if (!profile) throw new Error(`No hay emulador para la consola «${systemId}»`);
  return profile;
}

/** El archivo del núcleo de una consola, para saber si está antes de abrirlo. */
export const coreFile = (systemId: string): string => profileFor(systemId).file;

/** El emulador de una consola, con su núcleo, que está en `coresDir`. */
export function openEmulator(
  system: Pick<SystemPlugin, 'id' | 'memoryMap'>,
  coresDir: string,
  dirs: { system: string; save: string },
  options?: EmulatorOptions,
): LibretroEmulator {
  const profile = profileFor(system.id);
  return new LibretroEmulator(join(coresDir, profile.file), dirs, system.memoryMap, options, profile);
}
