// A quién se espera con cada número de medallas (ADR 0056): el máximo de su equipo, leído de la ROM, igual en los dos juegos.
// En la primera ciudad te toca uno de tres, y en la última hay uno en cada edición, con los mismos niveles. Con las ocho,
// Ghechis, sin parar en el Alto Mando ni en N.
// Cada uno, con la clave de su nombre en `texts` (ADR 0075).
import type { Leaders } from '@ss-link/family-pokemon';
import type { Texts } from '../texts';

const LEADERS: readonly (readonly [key: keyof Texts['leaders'], level: number])[] = [
  ['striaton', 14],
  ['lenora', 20],
  ['burgh', 23],
  ['elesa', 27],
  ['clay', 31],
  ['skyla', 35],
  ['brycen', 39],
  ['opelucid', 43],
  ['ghetsis', 54],
];

/** Con sus nombres en ese idioma. */
export const leadersIn = (texts: Texts): Leaders => LEADERS.map(([key, level]) => [texts.leaders[key], level]);
