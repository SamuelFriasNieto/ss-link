// El premio por vencer a un entrenador: en el modo por conexión el juego no lo da, así que se calcula con su misma cuenta.

import { BY_CLASS } from '../tables';

/** Con una clase que no está en la tabla, el juego usa la tercera de ella. */
const UNKNOWN = 4;

export const MAX_MONEY = 999_999;

/** `level`: el del último Pokémon de su equipo. `pair`: un solo entrenador que siempre saca dos a la vez. */
export const prizeFor = (trainerClass: number, level: number, pair: boolean): number => level * 4 * (BY_CLASS[trainerClass] ?? UNKNOWN) * (pair ? 2 : 1);
