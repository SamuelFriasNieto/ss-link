import { defineKey } from './keys';

/**
 * Reconocer una partida del juego cargado (ADR 0081). La ofrece el motor, que conoce su formato. La app la usa antes de
 * importar un archivo: el emulador acepta cualquier cosa, y el tamaño no distingue dos juegos de la misma consola.
 */
export interface SaveCheck {
  /**
   * ¿Es una partida de este juego? Se miran su formato y las sumas de las partes que el motor conoce, no todas. Recibe el
   * archivo tal como lo usa el emulador, de cualquier tamaño, y no lo cambia. Puede dar por buena la de otra edición con el
   * mismo formato (HeartGold y SoulSilver).
   */
  accepts(save: Uint8Array): boolean;
}

export const SAVE_CHECK = defineKey<SaveCheck>('core.save-check');
