// El premio por vencer a un entrenador: en el modo por conexión el juego no lo da, así que se calcula con su misma cuenta.

/** Lo que vale cada clase de entrenador en un programa, por su número, y lo que vale una que no está. */
export interface Prizes {
  byClass: readonly number[];
  unknown: number;
}

export const MAX_MONEY = 999_999;

/** `level`: el del último Pokémon de su equipo. `pair`: un solo entrenador que siempre saca dos a la vez. */
export const prizeFor = ({ byClass, unknown }: Prizes, trainerClass: number, level: number, pair: boolean): number =>
  level * 4 * (byClass[trainerClass] ?? unknown) * (pair ? 2 : 1);
