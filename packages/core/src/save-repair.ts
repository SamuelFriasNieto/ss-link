import { defineKey } from './keys';

/**
 * Rescatar una partida que el propio juego no sabe cargar bien (ADR 0077). La ofrece el motor que conozca un fallo así de
 * su juego. La app la usa cuando se atasca: avisa al jugador y, solo si él lo pide, cambia el archivo de la partida.
 */
export interface SaveRepair {
  /** Qué ha pasado y qué cambiará la reparación, para el jugador y en su idioma. */
  readonly about: string;
  /** El juego se ha quedado atascado al cargar la partida. Se pregunta en cada fotograma: no lee nada. */
  stuck(): boolean;
  /** Una copia de la partida (el archivo entero) ya reparada, o null si no es una que se sepa reparar. No cambia la que recibe. */
  repair(save: Uint8Array): Uint8Array | null;
}

export const SAVE_REPAIR = defineKey<SaveRepair>('core.save-repair');
