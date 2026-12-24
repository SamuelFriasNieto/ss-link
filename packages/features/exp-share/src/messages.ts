import type { LevelCapInfo } from '@ss-link/family-pokemon';

/** Lo que se puede elegir: qué parte de lo que gana cada uno de los que combaten ganan los demás. 0, apagado. */
export const PERCENTS: readonly number[] = [0, 50, 60, 70, 80, 90, 100];

/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface ExpShareMsg {
  percent: number;
  cap?: LevelCapInfo & { offset: number | null };
  /** Algo que contar un momento: la app lo enseña como notificación sobre el juego; con `failed`, como un fallo. */
  notice?: string;
  failed?: true;
  /** Por qué en este juego no se puede, o null si se puede. */
  reason: string | null;
}

/** Lo que la interfaz pide a la lógica: cómo está (al montarse), o cambiarlo. A las dos contesta con un `ExpShareMsg`. */
export type ExpShareRequest = { t: 'get' } | { t: 'cap'; offset: number | null } | { t: 'set'; percent: number };
