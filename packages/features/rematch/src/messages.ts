import type { RematchAsk } from '@ss-link/family-pokemon';

/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface RematchMsg {
  on: boolean;
  /** Por qué en este juego no se puede, o null si se puede. */
  reason: string | null;
  /** Quien espera a que se le conteste, o null. */
  ask: RematchAsk | null;
}

/** Lo que la interfaz pide a la lógica: cómo está (al montarse), cambiarlo, o contestar a quien espera. */
export type RematchRequest = { t: 'get' } | { t: 'set'; on: boolean } | { t: 'answer'; yes: boolean };
