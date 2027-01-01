import { defineKey } from './keys';

/**
 * Cuándo no se puede guardar ni cargar un estado, ni importar una partida (ADR 0082). La ofrece el motor que hace con el
 * juego algo que otro jugador hace a la vez en el suyo: volver atrás a mitad desharía solo un lado.
 */
export interface StateLock {
  readonly locked: boolean;
}

export const STATE_LOCK = defineKey<StateLock>('core.state-lock');
