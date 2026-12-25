/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface InstantTextMsg {
  on: boolean;
  /** Por qué en este juego no se puede, o null si se puede. */
  reason: string | null;
}

/** Lo que la interfaz pide a la lógica: cómo está (al montarse), o cambiarlo. A las dos contesta con un `InstantTextMsg`. */
export type InstantTextRequest = { t: 'get' } | { t: 'set'; on: boolean };
