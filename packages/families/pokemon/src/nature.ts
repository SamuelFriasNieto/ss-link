import type { StatSet } from './gen4/pk4';

/** Nombres en español de las 25 naturalezas, en el orden de los juegos (el número de la naturaleza). */
const NAMES = [
  'Fuerte', 'Huraña', 'Audaz', 'Firme', 'Pícara',
  'Osada', 'Dócil', 'Plácida', 'Agitada', 'Floja',
  'Miedosa', 'Activa', 'Seria', 'Alegre', 'Ingenua',
  'Modesta', 'Afable', 'Mansa', 'Tímida', 'Alocada',
  'Serena', 'Amable', 'Grosera', 'Cauta', 'Rara',
];

/** La naturaleza n sube la estadística n / 5 y baja la n % 5, en este orden. Si coinciden, es neutra. */
const AFFECTED = ['atk', 'def', 'spe', 'spa', 'spd'] as const satisfies readonly (keyof StatSet)[];

export type NatureStat = (typeof AFFECTED)[number];

export interface NatureInfo {
  name: string;
  /** La estadística que sube un 10 %, o null si es neutra. */
  up: NatureStat | null;
  /** La estadística que baja un 10 %, o null si es neutra. */
  down: NatureStat | null;
}

/** Nombre y efecto de la naturaleza `n` (0-24), o null si no existe. Es igual en todas las generaciones. */
export function natureInfo(n: number): NatureInfo | null {
  if (!Number.isInteger(n) || n < 0 || n >= NAMES.length) return null;
  const up = AFFECTED[Math.floor(n / AFFECTED.length)];
  const down = AFFECTED[n % AFFECTED.length];
  return up === down ? { name: NAMES[n], up: null, down: null } : { name: NAMES[n], up, down };
}
