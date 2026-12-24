import type { RepelMode } from '@ss-link/family-pokemon';

/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface RepelMsg {
  mode: RepelMode;
  /** Por qué en este juego no se puede, o null si se puede. */
  reason: string | null;
}

/** Lo que la interfaz pide a la lógica: cómo está (al montarse), o cambiarlo. A las dos contesta con un `RepelMsg`. */
export type RepelRequest = { t: 'get' } | { t: 'set'; mode: RepelMode };
