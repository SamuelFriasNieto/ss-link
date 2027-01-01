// A quién se espera con cada número de medallas (ADR 0056): el máximo de su equipo, leído de la ROM (`trainers` de `archives`),
// igual en los dos juegos de cada programa. Con las ocho, el Campeón, sin parar en el Alto Mando. Cada uno, con la clave de su
// nombre en `texts` (ADR 0075).
import type { Leaders } from '@ss-link/family-pokemon';
import type { ProgramData } from '../programs';
import type { Texts } from '../texts';

type Level = readonly [key: keyof Texts['leaders'], level: number];

const XY: readonly Level[] = [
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
const ORAS: readonly Level[] = [
  ['roxanne', 14],
  ['brawly', 16],
  ['wattson', 21],
  ['flannery', 28],
  ['norman', 30],
  ['winona', 35],
  ['tateLiza', 45],
  ['wallace', 46],
  ['steven', 59],
];
const LEADERS: Record<ProgramData['programId'], readonly Level[]> = { xy: XY, oras: ORAS };

/** Los de ese programa, con sus nombres en ese idioma. */
export const leadersIn = (programId: ProgramData['programId'], texts: Texts): Leaders => LEADERS[programId].map(([key, level]) => [texts.leaders[key], level]);
