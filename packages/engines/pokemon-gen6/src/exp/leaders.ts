// A quién se espera con cada número de medallas (ADR 0056): el máximo de su equipo, leído de la ROM (`a/0/4/0`), igual en los
// dos juegos. Con las ocho, Dianta, sin parar en el Alto Mando. Cada uno, con la clave de su nombre en `texts` (ADR 0075).
import type { Leaders } from '@ss-link/family-pokemon';
import type { Texts } from '../texts';

const LEADERS: readonly (readonly [key: keyof Texts['leaders'], level: number])[] = [
  ['viola', 12],
  ['grant', 25],
  ['korrina', 32],
  ['ramos', 34],
  ['clemont', 37],
  ['valerie', 42],
  ['olympia', 48],
  ['wulfric', 59],
  ['diantha', 68],
];

/** Con sus nombres en ese idioma. */
export const leadersIn = (texts: Texts): Leaders => LEADERS.map(([key, level]) => [texts.leaders[key], level]);
