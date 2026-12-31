import type { MemoryRegion } from '@ss-link/core';
import { azaharMemory } from './azahar-memory';
import { AzaharSave } from './azahar-save';
import { AzaharClock, type ConsoleClock, CoreClock, msvcrtZone, SYNCED_CLOCK, zoneOfItsOwn } from './core-clock';
import { BlockMemory, type GameMemory, MappedMemory } from './game-memory';
import { CartridgeSave, type GameSave } from './game-save';
import type { LibretroCore } from './libretro';
import { mgbaMemory } from './mgba-memory';
import { MgbaSave } from './mgba-save';

/** Lo que cambia de un núcleo a otro (ADR 0074). Lo demás es libretro, igual para todos. */
export interface CoreProfile {
  /** El archivo, dentro de la carpeta de los núcleos. */
  file: string;
  /** Las opciones que no van con su valor de serie. `resolution`: la que se va a dibujar de verdad. */
  options(resolution: number): Record<string, string>;
  /** Cómo dibuja a más resolución que la consola (ADR 0070): con el OpenGL que le abrimos, él solo, o de ninguna manera. */
  upscaling: 'our-gl' | 'own' | 'none';
  /** Cómo se le pone la hora (ADR 0026). */
  clock(core: LibretroCore): ConsoleClock;
  memory(core: LibretroCore, region: MemoryRegion): GameMemory;
  /** Dónde está la partida guardada. `saveDir`: la carpeta de partidas que se le da al núcleo. */
  save(core: LibretroCore, saveDir: string): GameSave;
}

/** Lo que cambia en macOS, en ADR 0081. */
const MAC = process.platform === 'darwin';

const library = (core: string) => `${core}_libretro.${MAC ? 'dylib' : 'dll'}`;

/** La zona horaria que leen melonDS y mGBA. */
const zoneOf = (core: LibretroCore) => (MAC ? zoneOfItsOwn(core.func('void sslink_set_zone(bool fixed, int64_t seconds_west)')) : msvcrtZone());

/** Cómo dibuja melonDS a más resolución: `compute` es el mejor, pero pide un OpenGL que macOS no tiene. */
const RENDER_MODE = MAC ? 'opengl' : 'compute';

export const MELONDS: CoreProfile = {
  file: library('melondsds'),
  options: (resolution) => ({
    ...SYNCED_CLOCK,
    ...(resolution === 1 ? {} : { melonds_render_mode: RENDER_MODE, melonds_opengl_resolution: String(resolution) }),
  }),
  upscaling: 'our-gl',
  clock: (core) => new CoreClock(zoneOf(core)),
  memory: (core, region) => new BlockMemory(core, region),
  save: (core) => new CartridgeSave(core),
};

/** Abre Vulkan por su cuenta, sin ventana (ADR 0073). */
export const AZAHAR: CoreProfile = {
  file: library('azahar'),
  options: (resolution) => ({ citra_graphics_api: 'Vulkan', citra_resolution_factor: String(resolution) }),
  upscaling: 'own',
  clock: (core) => new AzaharClock(core.func('bool sslink_set_clock(uint64_t milliseconds)')),
  memory: (core, region) => new MappedMemory(core, azaharMemory(core), region),
  save: (_core, saveDir) => new AzaharSave(saveDir),
};

/** Lee la hora como melonDS (ADR 0080). No dibuja a más resolución que la consola. */
export const MGBA: CoreProfile = {
  file: library('mgba'),
  options: () => ({}),
  upscaling: 'none',
  clock: (core) => new CoreClock(zoneOf(core)),
  memory: (core, region) => new MappedMemory(core, mgbaMemory(core), region),
  save: (core) => new MgbaSave(core),
};
