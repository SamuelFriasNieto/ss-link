// A quién se espera con cada número de medallas (ADR 0056): el máximo de su equipo, leído de la ROM, igual en las dos
// versiones. Con las ocho, el campeón, sin parar en el Alto Mando.
import type { Leaders } from '@ss-link/family-pokemon';
import type { Texts } from '../texts';

export const leadersIn = ({ story: { bosses }, champion }: Texts): Leaders => [
  [bosses['gym-roxanne'], 15],
  [bosses['gym-brawly'], 19],
  [bosses['gym-wattson'], 24],
  [bosses['gym-flannery'], 29],
  [bosses['gym-norman'], 31],
  [bosses['gym-winona'], 33],
  [bosses['gym-tate-liza'], 42],
  [bosses['gym-juan'], 46],
  [champion, 58],
];
