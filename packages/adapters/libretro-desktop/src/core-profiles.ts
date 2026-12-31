import type { MemoryRegion } from '@ss-link/core';
import { azaharMemory } from './azahar-memory';
import { AzaharSave } from './azahar-save';
import { AzaharClock, type ConsoleClock, CoreClock, msvcrtZone, SYNCED_CLOCK } from './core-clock';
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
  /** Si el núcleo sabe llevar el sonido más despacio que el juego (ADR 0021), cómo se le dice cuánto. */
  soundSlowdown?(core: LibretroCore): (slowdown: number) => boolean;
  /** Dónde está la partida guardada. `saveDir`: la carpeta de partidas que se le da al núcleo. */
  save(core: LibretroCore, saveDir: string): GameSave;
}

export const MELONDS: CoreProfile = {
  file: 'melondsds_libretro.dll',
  options: (resolution) => ({
    ...SYNCED_CLOCK,
    ...(resolution === 1 ? {} : { melonds_render_mode: 'compute', melonds_opengl_resolution: String(resolution) }),
  }),
  upscaling: 'our-gl',
  clock: () => new CoreClock(msvcrtZone()),
  memory: (core, region) => new BlockMemory(core, region),
  save: (core) => new CartridgeSave(core),
};

/** Abre Vulkan por su cuenta, sin ventana (ADR 0073). */
export const AZAHAR: CoreProfile = {
  file: 'azahar_libretro.dll',
  options: (resolution) => ({ citra_graphics_api: 'Vulkan', citra_resolution_factor: String(resolution) }),
  upscaling: 'own',
  clock: (core) => new AzaharClock(core.func('bool sslink_set_clock(uint64_t milliseconds)')),
  memory: (core, region) => new MappedMemory(core, azaharMemory(core), region),
  soundSlowdown: (core) => core.func('bool sslink_set_sound_slowdown(double slowdown)'),
  save: (_core, saveDir) => new AzaharSave(saveDir),
};

/** Lee la hora como melonDS, de `msvcrt.dll` (ADR 0080). No dibuja a más resolución que la consola. */
export const MGBA: CoreProfile = {
  file: 'mgba_libretro.dll',
  options: () => ({}),
  upscaling: 'none',
  clock: () => new CoreClock(msvcrtZone()),
  memory: (core, region) => new MappedMemory(core, mgbaMemory(core), region),
  save: (core) => new MgbaSave(core),
};
