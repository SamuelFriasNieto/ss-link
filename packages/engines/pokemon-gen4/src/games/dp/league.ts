// El Alto Mando y Cintia de Diamante (ADR 0057), de los guiones de la ROM: los mismos números, marcas y salas que en Platino,
// con otros equipos. No hay revancha: tras la primera Liga se pelea con los mismos.
import type { League } from '../../duo-battle/league';

const members: Readonly<Record<string, readonly number[]>> = {
  'league-aaron': [261], // Alecrán
  'league-bertha': [262], // Gaia
  'league-flint': [263], // Fausto
  'league-lucian': [264], // Delos
  'league-cynthia': [267], // Cintia
};

/** La pone el juego al pasar por el Salón de la Fama, y el guion de Cintia la mira para saludar de otra manera. */
const cleared = 2404;

/** En orden, con las marcas de vencido, que el guion de la entrada borra al llegar. La de Cintia (180) no la borra nadie. */
const order: readonly (readonly [seat: string, flag: number | null])[] = [
  ['league-aaron', 176],
  ['league-bertha', 177],
  ['league-flint', 178],
  ['league-lucian', 179],
  ['league-cynthia', null],
];

/** 175, la entrada con su Centro, y 176 a 185, las salas, cada una con su ascensor delante. */
const maps = { first: 175, last: 185 };

export const LEAGUE: League = { members, cleared, order, maps };
