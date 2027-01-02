import { MEMORY_SAVE_RAM } from './libretro-types';
import type { LibretroCore } from './libretro';

/** Dónde tiene cada núcleo la partida guardada (ADR 0074): detrás de `saveRam` y `writeSaveRam`. */
export interface GameSave {
  /** Una partida de este juego que el núcleo dejó fuera de la carpeta de partidas, o null. Antes de `start`. */
  misplaced?(romPath: string): Uint8Array | null;
  /** Antes de que el núcleo cargue la ROM. */
  start(romPath: string): void;
  /** La última partida completa, o null si no hay. */
  read(): Uint8Array | null;
  /** Pone una partida, antes del primer fotograma. False si no se puede. */
  write(data: Uint8Array): boolean;
  /** Ha pasado un fotograma. */
  advanced(): void;
  /** Si los estados del núcleo no reponen la partida: uno suyo, con ella detrás. */
  addToState?(state: Uint8Array): Uint8Array;
  /** Separa lo que juntó `addToState`, o null si no lo es. `restore` pone la partida, o se prepara para la que guarde: después de que el núcleo acepte su estado. */
  fromState?(data: Uint8Array): { state: Uint8Array; restore(): boolean } | null;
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
