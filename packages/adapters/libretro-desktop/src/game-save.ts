import { MEMORY_SAVE_RAM } from './libretro-types';
import type { LibretroCore } from './libretro';

/** Dónde tiene cada núcleo la partida guardada (ADR 0074): detrás de `saveRam` y `writeSaveRam`. */
export interface GameSave {
  /** Antes de que el núcleo cargue la ROM. */
  start(romPath: string): void;
  /** La última partida completa, o null si no hay. */
  read(): Uint8Array | null;
  /** Pone una partida, antes del primer fotograma. False si no se puede. */
  write(data: Uint8Array): boolean;
  /** Ha pasado un fotograma. */
  advanced(): void;
}

/** La memoria de guardado del cartucho, que da el propio núcleo. */
export class CartridgeSave implements GameSave {
  constructor(private readonly core: LibretroCore) {}

  start(): void {}

  read(): Uint8Array | null {
    return this.core.memory(MEMORY_SAVE_RAM);
  }

  write(data: Uint8Array): boolean {
    return this.core.writeMemory(MEMORY_SAVE_RAM, data);
  }

  advanced(): void {}
}
